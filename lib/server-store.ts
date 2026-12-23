import { promises as fs } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

export const STORE_COLLECTIONS = ['exams', 'submissions', 'documents', 'classes'] as const
export type StoreCollection = (typeof STORE_COLLECTIONS)[number]

export type StoreRow = Record<string, unknown> & { id: string }

export function isStoreCollection(value: string): value is StoreCollection {
  return (STORE_COLLECTIONS as readonly string[]).includes(value)
}

const DATA_DIR = path.join(process.cwd(), '.data')

type StoreGlobal = typeof globalThis & {
  __thtStoreLocks?: Map<string, Promise<void>>
}

function collectionLocks(): Map<string, Promise<void>> {
  const holder = globalThis as StoreGlobal
  if (!holder.__thtStoreLocks) holder.__thtStoreLocks = new Map()
  return holder.__thtStoreLocks
}

/**
 * Khóa ghi tuần tự theo từng collection trong cùng tiến trình Node.
 * Giúp nhiều request đồng thời không ghi đè mất dữ liệu của nhau.
 */
async function withCollectionLock<T>(collection: StoreCollection, task: () => Promise<T>): Promise<T> {
  const locks = collectionLocks()
  const previous = locks.get(collection) ?? Promise.resolve()
  let release!: () => void
  const current = new Promise<void>((resolve) => {
    release = resolve
  })
  const queued = previous.then(() => current)
  locks.set(collection, queued)
  await previous
  try {
    return await task()
  } finally {
    release()
    if (locks.get(collection) === queued) locks.delete(collection)
  }
}

function fileOf(collection: StoreCollection) {
  return path.join(DATA_DIR, `${collection}.json`)
}

async function readRows(collection: StoreCollection): Promise<StoreRow[]> {
  const file = fileOf(collection)
  let raw: string
  try {
    raw = await fs.readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }

  if (!raw.trim()) return []

  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (row): row is StoreRow =>
        Boolean(row) && typeof row === 'object' && !Array.isArray(row) && typeof (row as { id?: unknown }).id === 'string',
    )
  } catch (error) {
    if (error instanceof SyntaxError) {
      // Giữ lại bản sao tệp hỏng để điều tra thay vì âm thầm ghi đè mất dữ liệu.
      const backup = `${file}.corrupt-${Date.now()}`
      await fs.rename(file, backup).catch(() => undefined)
      console.warn(`[store] Tệp ${collection}.json không hợp lệ, đã chuyển sang ${path.basename(backup)}.`)
      return []
    }
    throw error
  }
}

async function writeRows(collection: StoreCollection, rows: StoreRow[]) {
  await fs.mkdir(DATA_DIR, { recursive: true })
  const file = fileOf(collection)
  const payload = JSON.stringify(rows, null, 2)
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`
  await fs.writeFile(temp, payload, 'utf8')
  try {
    await fs.rename(temp, file)
  } catch {
    // Windows đôi khi không cho rename đè tệp đang tồn tại — ghi trực tiếp là phương án dự phòng.
    await fs.writeFile(file, payload, 'utf8')
    await fs.unlink(temp).catch(() => undefined)
  }
}

function timestampOf(row: StoreRow): number {
  const raw = row.submitted_at ?? row.created_at
  if (typeof raw !== 'string') return 0
  const parsed = Date.parse(raw)
  return Number.isNaN(parsed) ? 0 : parsed
}

function sortRows(rows: StoreRow[]): StoreRow[] {
  return [...rows].sort((a, b) => timestampOf(b) - timestampOf(a))
}

export async function listStoreRows(
  collection: StoreCollection,
  filters: { id?: string; studentName?: string } = {},
): Promise<StoreRow[]> {
  return withCollectionLock(collection, async () => {
    let rows = await readRows(collection)
    if (filters.id) {
      rows = rows.filter((row) => row.id === filters.id)
    }
    if (filters.studentName) {
      const needle = filters.studentName.trim().toLowerCase()
      rows = rows.filter((row) => {
        const value = row.student_name ?? row.studentName
        return typeof value === 'string' && value.trim().toLowerCase() === needle
      })
    }
    return sortRows(rows)
  })
}

export async function upsertStoreRows(
  collection: StoreCollection,
  incoming: Array<Record<string, unknown>>,
): Promise<StoreRow[]> {
  return withCollectionLock(collection, async () => {
    const rows = await readRows(collection)
    const indexById = new Map(rows.map((row, index) => [row.id, index]))
    const saved: StoreRow[] = []

    for (const item of incoming) {
      const id =
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim()
          : collection === 'submissions' || !item.id
            ? randomUUID()
            : String(item.id)
      const nextRow: StoreRow = { ...item, id }

      if (collection === 'submissions') {
        if (typeof nextRow.submitted_at !== 'string' || !nextRow.submitted_at) {
          nextRow.submitted_at = new Date().toISOString()
        }
      } else if (typeof nextRow.created_at !== 'string' || !nextRow.created_at) {
        nextRow.created_at = new Date().toISOString()
      }

      const existingIndex = indexById.get(id)
      if (existingIndex === undefined) {
        indexById.set(id, rows.length)
        rows.push(nextRow)
      } else {
        rows[existingIndex] = nextRow
      }
      saved.push(nextRow)
    }

    await writeRows(collection, rows)
    return saved
  })
}

export async function deleteStoreRows(
  collection: StoreCollection,
  options: { id?: string; all?: boolean },
): Promise<number> {
  return withCollectionLock(collection, async () => {
    const rows = await readRows(collection)
    if (options.all) {
      const removed = rows.length
      if (removed > 0) await writeRows(collection, [])
      return removed
    }
    if (!options.id) return 0
    const next = rows.filter((row) => row.id !== options.id)
    const removed = rows.length - next.length
    if (removed > 0) await writeRows(collection, next)
    return removed
  })
}
