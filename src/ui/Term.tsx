const GLOSSARY_URL = 'https://claude.ai/artifact/8CYLT3qWoQ8iU14yAXrB4K'

/** A PDF term that links to the glossary. */
export function Term({ children }: { children: string }) {
  return (
    <a className="term" href={GLOSSARY_URL} target="_blank" rel="noreferrer" lang="en">
      {children}
    </a>
  )
}
