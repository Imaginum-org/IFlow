/** Download a page as a Word file, or print it (which is also how browsers save a PDF). */

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const CSS = `body{font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.5;color:#1b1b1f}h1{font-size:22pt}h2{font-size:16pt}h3{font-size:13pt}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #c9c9d1;padding:5pt 7pt;vertical-align:top;text-align:left}th{background:#f2f2f6}th p,td p{margin:0}
img{max-width:100%}img[data-width="40"]{width:40%}img[data-width="70"]{width:70%}pre{background:#f2f2f6;padding:8pt;font-family:Consolas,monospace;font-size:9.5pt;white-space:pre-wrap}code{font-family:Consolas,monospace}
blockquote{border-left:3pt solid #c9c9d1;margin-left:0;padding-left:10pt;color:#55555f}div[data-callout]{border-left:4pt solid #0b6a80;background:#f1f1fe;padding:6pt 10pt;margin:8pt 0}
div[data-callout=success]{border-color:#1eae7c;background:#eaf8f2}div[data-callout=warning]{border-color:#c98a1d;background:#fdf5e4}div[data-callout=danger]{border-color:#d1495b;background:#fcecef}a{color:#3f43d6}`;

/** `html` comes from the editor, so it only holds what the page schema allows. */
export function standaloneHtml(title: string, html: string, opts: { titleInBody: boolean }): string {
  const dom = new DOMParser().parseFromString(html, "text/html");
  // Word and print have no live checkboxes.
  dom.querySelectorAll('li[data-type="taskItem"]').forEach((li) => {
    const box = li.getAttribute("data-checked") === "true" ? "☑ " : "☐ ";
    li.querySelector("label")?.remove();
    (li.querySelector("p") ?? li).prepend(box);
  });
  dom.querySelectorAll('ul[data-type="taskList"]').forEach((ul) => ul.setAttribute("style", "list-style:none;padding-left:0"));
  return `<!DOCTYPE html><html xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${escape(title)}</title><style>${CSS}</style></head><body>${opts.titleInBody ? "" : `<h1>${escape(title)}</h1>`}${dom.body.innerHTML}</body></html>`;
}

export function downloadForWord(title: string, page: string) {
  const url = URL.createObjectURL(new Blob(["\ufeff", page], { type: "application/msword" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${title.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 100) || "Document"}.doc`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function printPage(page: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  frame.srcdoc = page;
  frame.onload = () => {
    const win = frame.contentWindow;
    if (!win) return frame.remove();
    win.onafterprint = () => frame.remove();
    win.focus();
    win.print();
  };
  document.body.appendChild(frame);
}
