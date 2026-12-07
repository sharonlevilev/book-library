import {
  Alert,
  Button,
  ButtonGroup,
  Container,
  Heading,
  HStack,
  Input,
  Link,
  Pagination,
  Spinner,
  Switch,
  Table,
  Text,
} from '@chakra-ui/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import {
  getBooks,
  getImportStatus,
  requestImport,
  startAutoImport,
  stopAutoImport,
  type Book,
  type ImportStatus,
} from './api.ts'
import { Reader } from './Reader.tsx'

const PAGE_SIZE = 20

/** One entry per title: the same book often exists in several formats. */
function groupByTitle(books: Book[]) {
  const editions = new Map<string, Book[]>()
  for (const book of books) {
    editions.set(book.title, [...(editions.get(book.title) ?? []), book])
  }
  return [...editions].map(([title, formats]) => ({ title, formats }))
}

function importStatusText(status: ImportStatus) {
  if (status.running) return 'Importing from S3…'
  if (!status.last) return 'No import has run yet.'
  const time = new Date(status.last.at).toLocaleTimeString()
  if (status.last.error) return `Import at ${time} failed: ${status.last.error}`
  const failed = status.last.failed ? `, ${status.last.failed} failed` : ''
  return `Last import at ${time}: ${status.last.imported} new${failed}.`
}

export default function App() {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [openBook, setOpenBook] = useState<Book | null>(null)

  // The library reloads only when the user clicks Refresh.
  const books = useQuery({
    queryKey: ['books'],
    queryFn: getBooks,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })
  const status = useQuery({
    queryKey: ['status'],
    queryFn: getImportStatus,
    refetchInterval: 2000,
  })
  const setStatus = (s: ImportStatus) => queryClient.setQueryData(['status'], s)
  const fetchNow = useMutation({ mutationFn: requestImport, onSuccess: setStatus })
  const autoOn = status.data?.autoEnabled
  const toggleAuto = useMutation({
    mutationFn: autoOn ? stopAutoImport : startAutoImport,
    onSuccess: setStatus,
  })

  const last = status.data?.last
  const hasUnseenBooks =
    !!last && last.imported > 0 && Date.parse(last.at) > books.dataUpdatedAt

  const term = search.trim().toLowerCase()
  const titles = groupByTitle(books.data ?? [])
  const matching = titles.filter((t) =>
    `${t.title} ${t.formats.map((b) => b.format).join(' ')}`.toLowerCase().includes(term),
  )
  // Refresh can shrink the list, so never show a page past the end.
  const lastPage = Math.max(1, Math.ceil(matching.length / PAGE_SIZE))
  const shownPage = Math.min(page, lastPage)
  const visible = matching.slice((shownPage - 1) * PAGE_SIZE, shownPage * PAGE_SIZE)
  const actionError = fetchNow.error ?? toggleAuto.error ?? status.error

  return (
    <Container maxW="4xl" py="8">
      <Heading size="2xl" mb="4">
        Book Library
      </Heading>

      <HStack wrap="wrap" gap="3" mb="2">
        <Button onClick={() => books.refetch()} loading={books.isFetching}>
          Refresh
        </Button>
        <Button
          variant="outline"
          onClick={() => fetchNow.mutate()}
          loading={fetchNow.isPending || status.data?.running}
          loadingText="Importing…"
        >
          Fetch from S3
        </Button>
        <Switch.Root
          checked={!!autoOn}
          onCheckedChange={() => toggleAuto.mutate()}
          disabled={!status.data || toggleAuto.isPending}
        >
          <Switch.HiddenInput />
          <Switch.Control />
          <Switch.Label>Auto import</Switch.Label>
        </Switch.Root>
      </HStack>

      <Text color="fg.muted" fontSize="sm">
        Refresh reloads the list from this server. Fetch imports new books from S3.
      </Text>
      <Text color="fg.muted" fontSize="sm" mb="4" aria-live="polite">
        {status.data && importStatusText(status.data)}
        {hasUnseenBooks && ' Click Refresh to see the new books.'}
      </Text>

      {actionError && (
        <Alert.Root status="error" mb="4">
          <Alert.Indicator />
          <Alert.Title>{actionError.message}</Alert.Title>
        </Alert.Root>
      )}

      {books.isPending ? (
        <Spinner aria-label="Loading books" />
      ) : books.isError ? (
        <Alert.Root status="error">
          <Alert.Indicator />
          <Alert.Title>Could not load the library: {books.error.message}</Alert.Title>
        </Alert.Root>
      ) : books.data.length === 0 ? (
        <Text>No books on the server yet. Fetch from S3, then Refresh.</Text>
      ) : (
        <>
          <HStack mb="3" gap="3">
            <Input
              aria-label="Search books"
              placeholder="Search by title or format"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
            />
            <Text fontSize="sm" color="fg.muted" whiteSpace="nowrap">
              {matching.length} of {titles.length} books
            </Text>
          </HStack>

          <Table.Root size="sm">
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeader>Title</Table.ColumnHeader>
                <Table.ColumnHeader width="48">Formats</Table.ColumnHeader>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {visible.map(({ title, formats }) => (
                <Table.Row key={title}>
                  <Table.Cell>
                    <Link
                      as="button"
                      variant="underline"
                      colorPalette="blue"
                      textAlign="start"
                      onClick={() => setOpenBook(formats[0])}
                    >
                      {title}
                    </Link>
                  </Table.Cell>
                  <Table.Cell>
                    <HStack gap="1">
                      {formats.map((book) => (
                        <Button
                          key={book.file}
                          size="2xs"
                          variant="surface"
                          aria-label={`Open ${title} as ${book.format}`}
                          onClick={() => setOpenBook(book)}
                        >
                          {book.format}
                        </Button>
                      ))}
                    </HStack>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>

          {lastPage > 1 && (
            <Pagination.Root
              mt="4"
              count={matching.length}
              pageSize={PAGE_SIZE}
              page={shownPage}
              onPageChange={(e) => setPage(e.page)}
            >
              <ButtonGroup variant="outline" size="sm" wrap="wrap">
                <Pagination.PrevTrigger asChild>
                  <Button>Previous</Button>
                </Pagination.PrevTrigger>
                <Pagination.Items
                  render={(item) => (
                    <Button variant={{ base: 'outline', _selected: 'solid' }}>
                      {item.value}
                    </Button>
                  )}
                />
                <Pagination.NextTrigger asChild>
                  <Button>Next</Button>
                </Pagination.NextTrigger>
              </ButtonGroup>
            </Pagination.Root>
          )}
        </>
      )}

      <Reader book={openBook} onClose={() => setOpenBook(null)} />
    </Container>
  )
}
