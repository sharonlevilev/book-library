// @vitest-environment jsdom
import { strToU8, zipSync } from 'fflate'
import { expect, it } from 'vitest'
import { epubToHtml } from './epub.ts'

const epub = (files: Record<string, string>) =>
  zipSync(
    Object.fromEntries(Object.entries(files).map(([path, text]) => [path, strToU8(text)])),
  ).buffer as ArrayBuffer

const container =
  '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/package.opf"/></rootfiles></container>'

it('joins the chapters in spine order', () => {
  const html = epubToHtml(
    epub({
      'META-INF/container.xml': container,
      'EPUB/package.opf': `<package xmlns="http://www.idpf.org/2007/opf">
        <manifest><item id="a" href="one.xhtml"/><item id="b" href="two.xhtml"/></manifest>
        <spine><itemref idref="b"/><itemref idref="a"/></spine></package>`,
      'EPUB/one.xhtml': '<html><body><p>First</p></body></html>',
      'EPUB/two.xhtml': '<html><body><p>Second</p></body></html>',
    }),
  )
  expect(html).toBe('<p>Second</p><hr><p>First</p>')
})

it('rejects a file that is not a valid EPUB', () => {
  expect(() => epubToHtml(epub({ 'hello.txt': 'hi' }))).toThrow('missing META-INF/container.xml')
})
