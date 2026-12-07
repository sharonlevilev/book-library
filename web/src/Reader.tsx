import {
  Alert,
  Badge,
  CloseButton,
  Dialog,
  HStack,
  Link,
  Portal,
  Spinner,
  Text,
} from '@chakra-ui/react'
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { bookUrl, fetchBook, type Book } from './api.ts'

export function Reader({ book, onClose }: { book: Book | null; onClose: () => void }) {
  return (
    <Dialog.Root
      open={!!book}
      onOpenChange={(e) => !e.open && onClose()}
      size="xl"
      placement="center"
      scrollBehavior="inside"
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content height="85vh">
            {book && (
              <>
                <Dialog.Header>
                  <HStack gap="3" pe="8">
                    <Dialog.Title>{book.title}</Dialog.Title>
                    <Badge>{book.format}</Badge>
                  </HStack>
                </Dialog.Header>
                <Dialog.Body>
                  <BookContent book={book} />
                </Dialog.Body>
                <Dialog.Footer justifyContent="flex-start">
                  <Link
                    href={bookUrl(book.file)}
                    target="_blank"
                    rel="noreferrer"
                    variant="underline"
                    colorPalette="blue"
                  >
                    Open in a new tab
                  </Link>
                </Dialog.Footer>
                <Dialog.CloseTrigger asChild>
                  <CloseButton size="sm" />
                </Dialog.CloseTrigger>
              </>
            )}
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  )
}

function BookContent({ book }: { book: Book }) {
  if (book.format === 'TXT') {
    return (
      <CachedBook file={book.file} load={(res) => res.text()}>
        {(text) => (
          <Text whiteSpace="pre-wrap" lineHeight="tall" maxW="65ch">
            {text}
          </Text>
        )}
      </CachedBook>
    )
  }
  if (book.format === 'DOCX') {
    return (
      <CachedBook file={book.file} load={docxToHtml}>
        {(html) => <SandboxedHtml title={book.title} html={html} />}
      </CachedBook>
    )
  }
  if (book.format === 'EPUB') {
    return (
      <CachedBook file={book.file} load={epubToHtml}>
        {(html) => <SandboxedHtml title={book.title} html={html} />}
      </CachedBook>
    )
  }
  if (book.format === 'PDF') {
    // The browser's own PDF viewer; repeat opens are served from the HTTP cache.
    return <iframe title={book.title} src={bookUrl(book.file)} style={frameStyle} />
  }
  return (
    <Text>
      {book.format} books cannot be shown here yet.{' '}
      <Link href={bookUrl(book.file)} download variant="underline">
        Download the book
      </Link>
    </Text>
  )
}

const frameStyle = { width: '100%', height: '100%', border: 0 }

// The policy stops the book from loading anything from the network, such as a tracking image.
const pageHead =
  `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">` +
  '<style>body{font:16px/1.7 system-ui,sans-serif;max-width:65ch;margin:0}</style>'

/** The book comes from outside, so its HTML gets a sandboxed frame: no scripts, no network, no access to this app. */
function SandboxedHtml({ title, html }: { title: string; html: string }) {
  return <iframe title={title} sandbox="" srcDoc={pageHead + html} style={frameStyle} />
}

async function docxToHtml(res: Response) {
  const mammoth = await import('mammoth')
  const { value } = await mammoth.convertToHtml({ arrayBuffer: await res.arrayBuffer() })
  return value
}

async function epubToHtml(res: Response) {
  const epub = await import('./epub.ts')
  return epub.epubToHtml(await res.arrayBuffer())
}

/**
 * Loads a book once and keeps the result under its own key: reopening within
 * 5 minutes does not hit the server, and a book nobody is reading is dropped
 * from memory after 10. With much heavier books, lower gcTime.
 */
function CachedBook<T>({
  file,
  load,
  children,
}: {
  file: string
  load: (res: Response) => Promise<T>
  children: (content: T) => ReactNode
}) {
  const book = useQuery({
    queryKey: ['book', file],
    queryFn: async () => load(await fetchBook(file)),
    staleTime: 5 * 60_000,
    gcTime: 10 * 60_000,
  })

  if (book.isPending) return <Spinner aria-label="Loading book" />
  if (book.isError) {
    return (
      <Alert.Root status="error">
        <Alert.Indicator />
        <Alert.Title>Could not open the book: {book.error.message}</Alert.Title>
      </Alert.Root>
    )
  }
  return children(book.data)
}
