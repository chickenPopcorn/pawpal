import { hasCombined } from "./hands/plan";
import { memo, useEffect, useEffectEvent, useRef, useState } from "react";
import { books, bookForSong, CLASSES_TITLE, songsInBook } from "./books";
import type { SongBook } from "./library";
import type { Song } from "./song";
import {
  gameName,
  WORKBOOK_SERIES,
  WORKBOOK_TITLE,
  stampText,
  type Stamps,
  type WorkbookPage,
} from "./workbook";

const bookPaths = {
  "recital-3": "M3 5h18v14H3z M8 5v8m4-8v8m4-8v8",
  "lesson-3": "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5Q17 3 12 6v14",
  nutcracker: "M12 2 6 10h3l-5 7h16l-5-7h3L12 2Zm0 15v5",
  movies: "M3 4h18v16H3zM7 4v16m10-16v16M3 9h4m10 0h4M3 15h4m10 0h4",
  classical:
    "M9 17V6l12-3v12M9 10l12-3M9 17a3 2.6 0 1 1-6 0 3 2.6 0 1 1 6 0Zm12-2a3 2.6 0 1 1-6 0 3 2.6 0 1 1 6 0Z",
  workbook: "m3 21 1-5L17 3l4 4L8 20Zm11-15 4 4M4 16l4 4",
};

export function BookIcon({ book }: { book: SongBook | "workbook" }) {
  return (
    <svg
      className="library-section-icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d={bookPaths[book]} />
    </svg>
  );
}

const searchText = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const songMatches = (song: Song, term: string) =>
  searchText(
    `${song.title} ${bookForSong(song).title} ${song.lesson?.composer ?? song.source?.composer ?? ""}`,
  ).includes(term);
const pageMatches = (page: WorkbookPage, term: string) =>
  searchText(
    `page ${page.page} ${page.title} ${gameName(page)} ${WORKBOOK_TITLE}`,
  ).includes(term);
const allBooks = (open: boolean) =>
  Object.fromEntries(books.map(({ id }) => [id, open])) as Record<
    SongBook,
    boolean
  >;

export const SongLibrary = memo(function SongLibrary({
  songs,
  selected,
  onSelect,
  workbook,
}: {
  songs: Song[];
  /** The open song's id, or "" while a workbook page is open. */
  selected: string;
  onSelect(song: Song): void;
  /** Music Workbook 3's pages, listed after the class books. */
  workbook?: {
    pages: readonly WorkbookPage[];
    /** The open page, if any. */
    selected: number | null;
    stamps: Stamps;
    onSelect(page: number): void;
  };
}) {
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  // Show the two hand demonstrations together when reopening either piece.
  const [expanded, setExpanded] = useState(() => {
    const current = songs.find((s) => s.id === selected);
    return { ...allBooks(false), movies: !!current && hasCombined(current) };
  });
  const [workbookOpen, setWorkbookOpen] = useState(false);
  const started = useRef(false);
  const revealSelection = useEffectEvent(() => {
    const song = songs.find((song) => song.id === selected);
    if (!song) return;
    const book = bookForSong(song).id;
    setExpanded((current) => ({ ...current, [book]: true }));
    setQuery((current) =>
      song && !songMatches(song, searchText(current.trim())) ? "" : current,
    );
  });
  useEffect(() => {
    if (started.current) revealSelection();
    started.current = true;
  }, [selected]);
  const openPage = workbook?.selected ?? null;
  useEffect(() => {
    if (openPage === null) return;
    // Preserve the filtered list while practicing and navigating between pages.
    setWorkbookOpen(true);
  }, [openPage]);
  const term = searchText(query.trim());
  const groups = books.map((book) => ({
    ...book,
    songs: songsInBook(songs, book.id).filter((song) =>
      songMatches(song, term),
    ),
  }));
  const classes = groups.filter((group) => group.collection === "classes");
  const others = groups.filter((group) => group.collection !== "classes");
  const pages = workbook?.pages.filter((page) => pageMatches(page, term)) ?? [];
  const count = groups.reduce(
    (sum, group) => sum + group.songs.length,
    pages.length,
  );
  const section = (group: (typeof groups)[number]) => {
    // The site ships before the new book appears in the shared index.
    if (group.id === "nutcracker" && !group.songs.length) return null;
    const visible = group.songs;
    if (term && !visible.length) return null;
    return (
      <section className="library-section" key={group.id}>
        <button
          className="library-section-toggle"
          aria-expanded={expanded[group.id]}
          aria-controls={`library-${group.id}`}
          onClick={() =>
            setExpanded((current) => ({
              ...current,
              [group.id]: !current[group.id],
            }))
          }
        >
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path d="m4.5 2.5 3.5 3.5-3.5 3.5" />
          </svg>
          <BookIcon book={group.id} />
          <span className="library-section-title">
            <small>{group.series}</small>
            {group.title}
          </span>
          <span className="library-section-count" aria-hidden="true">
            {group.songs.length}
          </span>
        </button>
        <div id={`library-${group.id}`} hidden={!expanded[group.id]}>
          <div className="library-songs" aria-label={group.title}>
            {visible.map((song) => (
              <button
                key={song.id}
                className="song"
                aria-pressed={song.id === selected}
                onClick={() => onSelect(song)}
              >
                {song.title}
                <small>
                  {song.library?.suggestedPositions
                    ? "Full piano · Suggested fingering"
                    : song.lesson
                      ? `${song.lesson.level} · ${song.lesson.bpm} BPM · Fingering`
                      : "Full piano · No finger numbers"}
                </small>
              </button>
            ))}
            {!visible.length && (
              <p className="library-empty">No songs in this book yet.</p>
            )}
          </div>
        </div>
      </section>
    );
  };
  return (
    <>
      <div className="nav-label">
        {CLASSES_TITLE}{" "}
        {!term && (
          <span>
            {classes.reduce((sum, group) => sum + group.songs.length, 0)}
          </span>
        )}
      </div>
      <input
        ref={search}
        type="search"
        className="library-search"
        aria-label="Search songs and workbook pages"
        placeholder="Songs or pages…"
        value={query}
        onChange={(event) => {
          const value = event.target.value;
          setQuery(value);
          if (value.trim()) {
            setExpanded(allBooks(true));
            setWorkbookOpen(true);
          }
        }}
      />
      {term && (
        <div className="library-results">
          <span role="status">
            {count === 0
              ? "No matches"
              : count === 1
                ? "1 result"
                : `${count} results`}
          </span>
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setQuery("");
              search.current?.focus();
            }}
          >
            Clear
          </button>
        </div>
      )}
      {classes.map(section)}
      {workbook && (!term || pages.length > 0) && (
        <section className="library-section">
          <button
            className="library-section-toggle"
            aria-expanded={workbookOpen}
            aria-controls="library-workbook-3"
            onClick={() => setWorkbookOpen((open) => !open)}
          >
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="m4.5 2.5 3.5 3.5-3.5 3.5" />
            </svg>
            <BookIcon book="workbook" />
            <span className="library-section-title">
              <small>{WORKBOOK_SERIES}</small>
              {WORKBOOK_TITLE}
            </span>
            <span className="library-section-count" aria-hidden="true">
              {pages.length}
            </span>
          </button>
          <div id="library-workbook-3" hidden={!workbookOpen}>
            <div className="library-songs" aria-label={WORKBOOK_TITLE}>
              {pages.map((page) => {
                const day = workbook.stamps[page.page];
                return (
                  <button
                    key={page.page}
                    className="song"
                    aria-pressed={page.page === workbook.selected}
                    onClick={() => workbook.onSelect(page.page)}
                  >
                    {`Page ${page.page} · ${page.title}`}
                    <small>
                      {gameName(page)}
                      {day ? ` · Done ${stampText(day)}` : ""}
                    </small>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}
      {others.map(section)}
    </>
  );
});
