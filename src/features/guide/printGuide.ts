// Opens a clean, printable copy of the guide (browser "Save as PDF").
import type { GuideBlock, GuideChapter } from './guideTypes'

function esc(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function blockHtml(b: GuideBlock): string {
  switch (b.kind) {
    case 'p': return `<p>${esc(b.text)}</p>`
    case 'steps': return `<ol>${b.items.map(i => `<li>${esc(i)}</li>`).join('')}</ol>`
    case 'list': return `<ul>${b.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`
    case 'tip': return `<p class="tip"><strong>Tip:</strong> ${esc(b.text)}</p>`
    case 'note': return `<p class="note"><strong>Note:</strong> ${esc(b.text)}</p>`
  }
}

export function guideHtml(chapters: GuideChapter[], heading: string): string {
  const toc = chapters.map((c, i) => `<li>${i + 1}. ${esc(c.title)}</li>`).join('')
  const body = chapters.map((c, i) => `
    <section class="chapter">
      <h2>${i + 1}. ${esc(c.title)}</h2>
      ${c.sections.map((s, j) => `<h3>${i + 1}.${j + 1} ${esc(s.title)}</h3>${s.blocks.map(blockHtml).join('')}`).join('')}
    </section>`).join('')
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(heading)}</title>
<style>
  body{font-family:Arial,Helvetica,sans-serif;color:#1e293b;max-width:760px;margin:32px auto;padding:0 20px;line-height:1.55;font-size:13px}
  h1{color:#570861;font-size:26px;margin:0} .sub{color:#64748b;margin:4px 0 24px}
  h2{color:#570861;border-bottom:2px solid #e9d5ff;padding-bottom:4px;margin-top:28px}
  h3{font-size:14px;margin:18px 0 4px} li{margin:3px 0}
  .tip{background:#f5f3ff;border-left:3px solid #682bd7;padding:6px 10px}
  .note{background:#fff7ed;border-left:3px solid #f59e0b;padding:6px 10px}
  .chapter{page-break-before:always} .chapter:first-of-type{page-break-before:auto}
  @media print{body{margin:0}}
</style></head><body>
<h1>${esc(heading)}</h1><p class="sub">DIGITRACKER by DIGI5Y · digitracker-app.digi5y.co</p>
<h2>Contents</h2><ol style="list-style:none;padding:0">${toc}</ol>
${body}
</body></html>`
}

export function printGuide(chapters: GuideChapter[], heading: string): void {
  const win = window.open('', '_blank')
  if (!win) return
  win.document.open()
  win.document.write(guideHtml(chapters, heading))
  win.document.close()
  win.focus()
  setTimeout(() => win.print(), 300)
}
