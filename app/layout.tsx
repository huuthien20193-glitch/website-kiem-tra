import type { Metadata, Viewport } from 'next';
import { Be_Vietnam_Pro } from 'next/font/google';
import './globals.css';
import { ThemeProvider } from '@/lib/theme';
import { FeedbackProvider } from '@/components/ui/FeedbackProvider';

/**
 * Font chủ đạo của toàn web: Be Vietnam Pro — hỗ trợ đầy đủ dấu tiếng Việt,
 * hiển thị giống nhau trên Windows/Mac/Android (Segoe UI chỉ có trên Windows).
 * next/font tự tải font về và host cùng web, nên lúc chạy KHÔNG cần mạng tới Google.
 * - subset 'vietnamese' bắt buộc để có đủ chữ có dấu.
 * - variable '--font-be-vietnam' được gắn vào <html> và dùng trong globals.css (--font-sans).
 */
const beVietnamPro = Be_Vietnam_Pro({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
  variable: '--font-be-vietnam',
});

export const metadata: Metadata = {
  // Địa chỉ gốc của web — cần để các thẻ openGraph sinh ra đường dẫn tuyệt đối.
  metadataBase: new URL('https://website-kiem-tra.onrender.com'),
  title: {
    default: 'THTEDUexam – Hệ thống kiểm tra trực tuyến',
    template: '%s · THTEDUexam',
  },
  description:
    'THTEDUexam – Hệ thống kiểm tra và quản lý bài thi trực tuyến dành cho giáo viên và học sinh. Tạo đề trắc nghiệm dạng ảnh, thu bài tự luận, chấm điểm tự động và xuất bảng điểm.',
  applicationName: 'THTEDUexam',
  authors: [{ name: 'Sư phạm Tin học' }],
  keywords: ['kiểm tra trực tuyến', 'quản lý bài thi', 'chấm trắc nghiệm', 'giáo viên', 'học sinh'],
  openGraph: {
    title: 'THTEDUexam – Hệ thống kiểm tra trực tuyến',
    description:
      'Tạo đề nhanh, chấm điểm tự động — nền tảng kiểm tra trực tuyến dành cho giáo viên và học sinh.',
    type: 'website',
    locale: 'vi_VN',
    siteName: 'THTEDUexam',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#059669',
  // Đổi qua class `.dark` trên <html> qua localStorage — không hardcode scheme ở đây.
  colorScheme: 'light',
};

/**
 * Script chạy trước hydration để áp dụng theme đã lưu (tránh flash trắng).
 * Hỗ trợ 'light' | 'dark' | 'system' trong localStorage `tht_theme`.
 */
const themeInitScript = `(function(){try{var t=localStorage.getItem('tht_theme');var d=t==='dark'||(t!=='light'&&(window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches));var el=document.documentElement;el.classList.toggle('dark',d);var m=document.querySelector('meta[name="color-scheme"]');if(m)m.content=d?'dark':'light';}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={`h-full ${beVietnamPro.variable}`} suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light" />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-full">
        <ThemeProvider>
          <FeedbackProvider>{children}</FeedbackProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
