import { strFromU8, unzipSync } from 'fflate'

/**
 * Turns an EPUB (a zip of XHTML chapters) into one HTML page, chapters in reading order.
 * shortcut: text only, the book's own images and CSS are not shown; switch to a
 * full EPUB renderer if books rely on them.
 */
export function epubToHtml(data: ArrayBuffer): string {
  const files = unzipSync(new Uint8Array(data))
  const parse = (path: string, type: DOMParserSupportedType) => {
    const file = files[path]
    if (!file) throw new Error(`The EPUB is missing ${path}`)
    return new DOMParser().parseFromString(strFromU8(file), type)
  }

  const packagePath = parse('META-INF/container.xml', 'application/xml')
    .querySelector('rootfile')
    ?.getAttribute('full-path')
  if (!packagePath) throw new Error('The EPUB has no package file')

  const pkg = parse(packagePath, 'application/xml')
  const folder = packagePath.slice(0, packagePath.lastIndexOf('/') + 1)
  const hrefById = new Map(
    [...pkg.querySelectorAll('manifest > item')].map((item) => [
      item.getAttribute('id'),
      item.getAttribute('href'),
    ]),
  )

  return [...pkg.querySelectorAll('spine > itemref')]
    .map((ref) => hrefById.get(ref.getAttribute('idref')))
    .filter((href) => href != null)
    .map((href) => parse(folder + decodeURIComponent(href), 'text/html').body.innerHTML)
    .join('<hr>')
}
