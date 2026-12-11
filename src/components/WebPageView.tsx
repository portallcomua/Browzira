import type { WebPagePayload } from '../types/browzira';

interface WebPageViewProps {
  page: WebPagePayload;
}

export function WebPageView({ page }: WebPageViewProps) {
  return (
    <div className="h-full flex flex-col bg-white dark:bg-slate-950">
      <iframe
        key={page.finalUrl}
        title={page.title}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        srcDoc={page.html}
        className="flex-1 w-full bg-white border-0"
      />
    </div>
  );
}
