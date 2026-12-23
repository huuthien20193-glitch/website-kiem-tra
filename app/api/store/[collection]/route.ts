import {
  deleteStoreRows,
  isStoreCollection,
  listStoreRows,
  upsertStoreRows,
} from '@/lib/server-store'

// Kho dự phòng phía máy chủ: route luôn chạy theo request vì đọc request và ghi tệp runtime.
type RouteContext = {
  params: Promise<{ collection: string }>
}

function errorResponse(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } })
}

async function resolveCollection(context: RouteContext) {
  const { collection } = await context.params
  return isStoreCollection(collection) ? collection : null
}

export async function GET(request: Request, context: RouteContext) {
  const collection = await resolveCollection(context)
  if (!collection) return errorResponse('Bộ sưu tập không hợp lệ.', 404)

  const url = new URL(request.url)
  const id = url.searchParams.get('id') ?? undefined
  const studentName = url.searchParams.get('student_name') ?? undefined

  try {
    const rows = await listStoreRows(collection, { id, studentName })
    return Response.json(rows, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error(`[store] Không thể đọc ${collection}:`, error)
    return errorResponse('Không thể đọc dữ liệu từ kho máy chủ.', 500)
  }
}

export async function POST(request: Request, context: RouteContext) {
  const collection = await resolveCollection(context)
  if (!collection) return errorResponse('Bộ sưu tập không hợp lệ.', 404)

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errorResponse('Dữ liệu JSON không hợp lệ.', 400)
  }

  const isArray = Array.isArray(body)
  const items = (isArray ? body : [body]) as unknown[]
  if (
    items.length === 0 ||
    items.some((item) => !item || typeof item !== 'object' || Array.isArray(item))
  ) {
    return errorResponse('Dữ liệu gửi lên không hợp lệ.', 400)
  }

  try {
    const saved = await upsertStoreRows(collection, items as Array<Record<string, unknown>>)
    if (isArray) {
      return Response.json(
        { ok: true, ids: saved.map((row) => row.id) },
        { headers: { 'Cache-Control': 'no-store' } },
      )
    }
    return Response.json(
      { ok: true, id: saved[0]?.id },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error(`[store] Không thể ghi ${collection}:`, error)
    return errorResponse('Không thể lưu dữ liệu vào kho máy chủ.', 500)
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const collection = await resolveCollection(context)
  if (!collection) return errorResponse('Bộ sưu tập không hợp lệ.', 404)

  const url = new URL(request.url)
  const all = url.searchParams.get('all') === '1' || url.searchParams.get('all') === 'true'
  const id = url.searchParams.get('id') ?? undefined
  if (!all && !id) {
    return errorResponse('Thiếu tham số id hoặc all.', 400)
  }

  try {
    const deleted = await deleteStoreRows(collection, all ? { all: true } : { id })
    return Response.json({ ok: true, deleted }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error(`[store] Không thể xóa ${collection}:`, error)
    return errorResponse('Không thể xóa dữ liệu khỏi kho máy chủ.', 500)
  }
}
