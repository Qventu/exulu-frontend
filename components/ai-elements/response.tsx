'use client';

import { stripIncompleteCitation } from "@/lib/chat/strip-incomplete-citation";
import { contextDisplayName } from "@/lib/demo/overlays";
import { chunkPreviewText } from '@/lib/chunk-preview';
import { isDemoMode } from '@/lib/demo/flag';
import { demoCitationOpenable } from '@/lib/demo/citations';
import { cn } from '@/lib/utils';
import type { ComponentProps, HTMLAttributes } from 'react';
import { isValidElement, memo, useMemo, useState, useEffect } from 'react';
import { parseMarkdownIntoBlocks } from 'streamdown';
import ReactMarkdown, { type Options } from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import rehypeRaw from 'rehype-raw';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { CodeBlock, CodeBlockCopyButton } from './code-block';
import 'katex/dist/katex.min.css';
import hardenReactMarkdown from 'harden-react-markdown';
import { BundledLanguage } from 'shiki';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { gql, useApolloClient, useMutation, useQuery } from '@apollo/client';
import { GET_CHUNK_BY_ID, GET_CHUNK_SOURCE_DOCUMENT, UPDATE_ITEM } from '@/queries/queries';
import { loadChunkSourceDocument, type ChunkSourceDocument } from '@/lib/chat/chunk-source-document';
import { getPresignedUrl } from '../primitives/file-picker';
import { ConfirmDialog } from '../primitives/confirm-dialog';
import Link from 'next/link';
import { AlertTriangle, Link as LinkIcon, Copy as CopyIcon } from '@/components/icons';
import { ShareLinkAnchor } from '@/components/artifacts/share-link-anchor';
import { toast } from "sonner";

/**
 * Parses markdown text and removes incomplete tokens to prevent partial rendering
 * of links, images, bold, and italic formatting during streaming.
 */
function parseIncompleteMarkdown(text: string): string {
  if (!text || typeof text !== 'string') {
    return text;
  }

  // Before the markdown rules: a citation marker is not markdown, and half
  // of one must not reach the screen (see lib/chat/strip-incomplete-citation).
  let result = stripIncompleteCitation(text);

  // Handle incomplete links and images
  // Pattern: [...] or ![...] where the closing ] is missing
  const linkImagePattern = /(!?\[)([^\]]*?)$/;
  const linkMatch = result.match(linkImagePattern);
  if (linkMatch) {
    // If we have an unterminated [ or ![, remove it and everything after
    const startIndex = result.lastIndexOf(linkMatch[1]);
    result = result.substring(0, startIndex);
  }

  // Handle incomplete bold formatting (**)
  const boldPattern = /(\*\*)([^*]*?)$/;
  const boldMatch = result.match(boldPattern);
  if (boldMatch) {
    // Count the number of ** in the entire string
    const asteriskPairs = (result.match(/\*\*/g) || []).length;
    // If odd number of **, we have an incomplete bold - complete it
    if (asteriskPairs % 2 === 1) {
      result = `${result}**`;
    }
  }

  // Handle incomplete italic formatting (__)
  const italicPattern = /(__)([^_]*?)$/;
  const italicMatch = result.match(italicPattern);
  if (italicMatch) {
    // Count the number of __ in the entire string
    const underscorePairs = (result.match(/__/g) || []).length;
    // If odd number of __, we have an incomplete italic - complete it
    if (underscorePairs % 2 === 1) {
      result = `${result}__`;
    }
  }

  // Handle incomplete single asterisk italic (*)
  const singleAsteriskPattern = /(\*)([^*]*?)$/;
  const singleAsteriskMatch = result.match(singleAsteriskPattern);
  if (singleAsteriskMatch) {
    // Count single asterisks that aren't part of **
    const singleAsterisks = result.split('').reduce((acc, char, index) => {
      if (char === '*') {
        // Check if it's part of a ** pair
        const prevChar = result[index - 1];
        const nextChar = result[index + 1];
        if (prevChar !== '*' && nextChar !== '*') {
          return acc + 1;
        }
      }
      return acc;
    }, 0);

    // If odd number of single *, we have an incomplete italic - complete it
    if (singleAsterisks % 2 === 1) {
      result = `${result}*`;
    }
  }

  // Handle incomplete single underscore italic (_)
  const singleUnderscorePattern = /(_)([^_]*?)$/;
  const singleUnderscoreMatch = result.match(singleUnderscorePattern);
  if (singleUnderscoreMatch) {
    // Count single underscores that aren't part of __
    const singleUnderscores = result.split('').reduce((acc, char, index) => {
      if (char === '_') {
        // Check if it's part of a __ pair
        const prevChar = result[index - 1];
        const nextChar = result[index + 1];
        if (prevChar !== '_' && nextChar !== '_') {
          return acc + 1;
        }
      }
      return acc;
    }, 0);

    // If odd number of single _, we have an incomplete italic - complete it
    if (singleUnderscores % 2 === 1) {
      result = `${result}_`;
    }
  }

  // Handle incomplete inline code blocks (`) - but avoid code blocks (```)
  const inlineCodePattern = /(`)([^`]*?)$/;
  const inlineCodeMatch = result.match(inlineCodePattern);
  if (inlineCodeMatch) {
    // Check if we're dealing with a code block (triple backticks)
    const hasCodeBlockStart = result.includes('```');
    const codeBlockPattern = /```[\s\S]*?```/g;
    const completeCodeBlocks = (result.match(codeBlockPattern) || []).length;
    const allTripleBackticks = (result.match(/```/g) || []).length;

    // If we have an odd number of ``` sequences, we're inside an incomplete code block
    // In this case, don't complete inline code
    const insideIncompleteCodeBlock = allTripleBackticks % 2 === 1;

    if (!insideIncompleteCodeBlock) {
      // Count the number of single backticks that are NOT part of triple backticks
      let singleBacktickCount = 0;
      for (let i = 0; i < result.length; i++) {
        if (result[i] === '`') {
          // Check if this backtick is part of a triple backtick sequence
          const isTripleStart = result.substring(i, i + 3) === '```';
          const isTripleMiddle =
            i > 0 && result.substring(i - 1, i + 2) === '```';
          const isTripleEnd = i > 1 && result.substring(i - 2, i + 1) === '```';

          if (!(isTripleStart || isTripleMiddle || isTripleEnd)) {
            singleBacktickCount++;
          }
        }
      }

      // If odd number of single backticks, we have an incomplete inline code - complete it
      if (singleBacktickCount % 2 === 1) {
        result = `${result}\``;
      }
    }
  }

  // Handle incomplete strikethrough formatting (~~)
  const strikethroughPattern = /(~~)([^~]*?)$/;
  const strikethroughMatch = result.match(strikethroughPattern);
  if (strikethroughMatch) {
    // Count the number of ~~ in the entire string
    const tildePairs = (result.match(/~~/g) || []).length;
    // If odd number of ~~, we have an incomplete strikethrough - complete it
    if (tildePairs % 2 === 1) {
      result = `${result}~~`;
    }
  }

  return result;
}

// Create a hardened version of ReactMarkdown
const HardenedMarkdown = hardenReactMarkdown(ReactMarkdown);

export type ResponseProps = HTMLAttributes<HTMLDivElement> & {
  options?: Options;
  children: Options['children'];
  allowedImagePrefixes?: ComponentProps<
    ReturnType<typeof hardenReactMarkdown>
  >['allowedImagePrefixes'];
  allowedLinkPrefixes?: ComponentProps<
    ReturnType<typeof hardenReactMarkdown>
  >['allowedLinkPrefixes'];
  defaultOrigin?: ComponentProps<
    ReturnType<typeof hardenReactMarkdown>
  >['defaultOrigin'];
  parseIncompleteMarkdown?: boolean;
  /**
   * Block-level memoization for streaming-hot call sites: the source is split
   * into top-level markdown blocks (streamdown's lexer-based splitter) and
   * each block renders through the SAME pipeline as the whole-document path,
   * memoized on its text. A growing streamed text then only re-parses its
   * last block per tick instead of the whole document (which is O(n²) over
   * the stream). Off by default — blocks parse as independent documents, so
   * cross-block references (e.g. reference-style link definitions) don't
   * resolve; enable only where content arrives incrementally.
   */
  chunked?: boolean;
};


// Custom component to render citations as badges with hover dialog
const WebSearchCitationBadge = ({ url, title, snippet }: {
  url: string;
  title: string;
  snippet: string;
}) => {
  const [isOpen, setIsOpen] = useState(false);

  if (!url) {
    return null;
  }

  // Extract the favicon URL and hostname from the domain
  let faviconUrl = '';
  let hostname = '';
  try {
    const urlObj = new URL(url);
    faviconUrl = `${urlObj.origin}/favicon.ico`;
    hostname = urlObj.hostname.replace(/^www\./, ''); // Remove 'www.' prefix if present
  } catch (error) {
    console.error('Error parsing URL for favicon:', error);
  }

  let preview: React.ReactNode | undefined = undefined;

  preview = (
    <div className="space-y-2 max-h-[500px] overflow-y-auto">
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="text-sm text-primary underline hover:text-primary/80"
      >
        Open the original web page here.
      </a>
      <iframe src={`${url}`} style={{ width: '100%', height: '100vh' }} title="Web viewer" />
    </div>
  );

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Badge
          variant="secondary"
          className="mx-1 inline-flex cursor-pointer items-center gap-1.5 text-xs font-normal hover:bg-secondary/80 m-1"
          title={url}
        >
          {faviconUrl && (
            <img
              src={faviconUrl}
              alt=""
              className="size-3 flex-shrink-0"
              onError={(e) => {
                // Hide the image if favicon fails to load
                (e.target as HTMLImageElement).style.display = 'none';
              }}
            />
          )}
          <span className="max-w-[200px] truncate capitalize">{title}</span>
          {hostname && (
            <span className="text-muted-foreground">· {hostname}</span>
          )}
        </Badge>
      </DialogTrigger>
      <DialogContent className="max-w-[900px] max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Link className="flex items-center gap-1" href={url} target="_blank">
                <span className="max-w-[700px] truncate hover:underline cursor-pointer">{title}
                  {hostname && (
                    <span className="text-muted-foreground"> · {hostname}</span>
                  )}
                </span>
                <LinkIcon className="size-4" />
              </Link>
            </div>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="text-sm">
            {/* content */}
            <div className="relative p-4 border-l-4 border-primary/30 bg-muted/30 rounded-md mb-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 italic text-muted-foreground">
                  <Response parseIncompleteMarkdown={false}>
                    {snippet}
                  </Response>
                </div>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(snippet);
                    toast.success("Copied to clipboard", { description: "The citation snippet has been copied." });
                  }}
                  className="flex-shrink-0 p-1.5 rounded hover:bg-muted transition-colors"
                  title="Copy snippet to clipboard"
                >
                  <CopyIcon className="size-3.5" />
                </button>
              </div>
            </div>
            {/* preview */}
            <div className="space-y-2 max-h-[500px] overflow-y-auto">
              <iframe src={`${url}`} style={{ width: '100%', height: '100vh' }} title="Web viewer" />
            </div>

          </div>

          <table className="w-full border-collapse border border-border text-xs text-muted-foreground mt-4">
            <thead>
              <tr>
                <th className="px-4 py-2 text-left font-semibold border-b border-border bg-muted/50">Field</th>
                <th className="px-4 py-2 text-left font-semibold border-b border-border bg-muted/50">Value</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-border">
                <td className="px-4 py-2">Domain</td>
                <td className="px-4 py-2">{new URL(url).hostname}</td>
              </tr>
              <tr className="border-b border-border">
                <td className="px-4 py-2">Page</td>
                <td className="px-4 py-2">{new URL(url).pathname}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
  );
};

// Stand-ins so the Apollo hooks below always receive a parsed document, even
// when the citation's context cannot form one; both are always skipped.
const NOOP_QUERY = gql`query CitationBadgeNoop { __typename }`;
const NOOP_MUTATION = gql`mutation CitationBadgeNoop { __typename }`;

// Custom component to render citations as badges with hover dialog
const KnowledgeSourceCitationBadge = ({ itemName, chunkId, chunkIndex, context, itemId }: {
  itemName: string;
  itemId: string;
  chunkId: string;
  chunkIndex: string;
  context: string;
}) => {
  const [isOpen, setIsOpen] = useState(false);

  // Every hook below runs on every render. A badge keeps its position in the
  // markdown tree across re-renders, so an early return here (for an empty
  // or unparseable context) changed the hook count between renders and threw
  // "Rendered fewer/more hooks" into the page-level error boundary — the
  // "Navigationsfehler" page ALGI users hit on turns that cite memories
  // (2026-11-11). Unusable contexts resolve to `undefined` instead and the
  // badge decides what to render after the last hook.
  const { query, mutation } = useMemo(() => {
    if (!context) return { query: undefined, mutation: undefined };
    try {
      return { query: GET_CHUNK_BY_ID(context), mutation: UPDATE_ITEM(context) };
    } catch (error) {
      console.error('Error parsing citation:', error);
      return { query: undefined, mutation: undefined };
    }
  }, [context]);
  // Memory citations carry no chunk: nothing to look up, the badge stays flat.
  const queryable = Boolean(query && chunkId);

  // Only fetch chunk data when hover card is opened
  const { data, loading } = useQuery(query ?? NOOP_QUERY, {
    variables: { id: chunkId },
    skip: !isOpen || !queryable,
    onError: (error) => {
      console.error('Error fetching chunk:', error);
    }
  });

  const [deactivated, setDeactivated] = useState(false);
  const [confirmDeactivateOpen, setConfirmDeactivateOpen] = useState(false);
  const [updateItem, { loading: deactivating }] = useMutation(mutation ?? NOOP_MUTATION);

  // ConfirmDialog enforces the destructive-confirmation flow (design-system audit
  // R5; primitives/confirm-dialog.tsx). Reject onConfirm to keep the dialog open.
  const handleDeactivate = async () => {
    if (!itemId) return;
    try {
      await updateItem({ variables: { id: itemId, input: { archived: true } } });
      setDeactivated(true);
      toast.success('Source deactivated', { description: `${itemName} has been archived globally.` });
    } catch (error) {
      toast.error('Failed to deactivate source', { description: error instanceof Error ? error.message : 'Please try again.' });
      throw error;
    }
  };

  const chunk: {
    item_name: string;
    chunk_index: number;
    chunk_content: string;
    chunk_id: string;
    chunk_source: string;
    chunk_metadata: Record<string, string>;
    chunk_created_at: string;
    chunk_updated_at: string;
    item_id: string;
    item_external_id: string;
  } | undefined = data?.[`${context}_itemsChunkById`];

  // The original behind the chunk. The backend grants it by item access, so
  // it no longer matters whose upload directory the document lies in.
  const apollo = useApolloClient();
  // Kept with the chunk it belongs to: until the answer for the chunk on
  // screen has arrived, the dialog shows "loading" rather than a stale original.
  const [loadedSource, setLoadedSource] = useState<{ chunkId: string; result: ChunkSourceDocument } | null>(null);
  const chunkMetadata = chunk?.chunk_metadata;
  const sourcePdf = chunkMetadata?.pdf;
  const sourceDocument = chunkMetadata?.document;
  const sourcePage = chunkMetadata?.page;
  const loadedChunkId = chunk?.chunk_id;

  useEffect(() => {
    if (!loadedChunkId || !context) return;
    let cancelled = false;
    loadChunkSourceDocument({
      metadata: { pdf: sourcePdf, document: sourceDocument, page: sourcePage },
      byItemAccess: async () => {
        const result = await apollo.query({
          query: GET_CHUNK_SOURCE_DOCUMENT(context),
          variables: { id: loadedChunkId },
          // The URL expires; a cached one would open an error page later.
          fetchPolicy: 'no-cache',
        });
        return result.data?.[`${context}_itemsChunkSourceDocument`] ?? null;
      },
      presign: getPresignedUrl,
    }).then((result) => {
      if (!cancelled) setLoadedSource({ chunkId: loadedChunkId, result });
    });
    return () => {
      cancelled = true;
    };
  }, [apollo, context, loadedChunkId, sourcePdf, sourceDocument, sourcePage]);

  const loadingSource = Boolean(loadedChunkId) && loadedSource?.chunkId !== loadedChunkId;
  const source: ChunkSourceDocument =
    loadedSource && loadedSource.chunkId === loadedChunkId ? loadedSource.result : { state: "none" };

  // Last hook above — only now may the badge opt out of rendering.
  if (!context || !query) {
    return null;
  }

  // The demo names the knowledge base as the Wissen page does; the product
  // shows the id with underscores spaced (and Title Case via the class).
  const contextLabel = isDemoMode() ? contextDisplayName(context) : context.replaceAll('_', ' ');
  let preview: React.ReactNode | undefined = undefined;
  if (loadingSource) {
    preview = <div className="text-sm text-muted-foreground">Loading the original document...</div>;
  } else if (source.state === "ok" && source.kind !== "file") {
    preview = (
      <div className="space-y-2 max-h-[500px] overflow-y-auto">
        <a
          href={source.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm text-primary underline hover:text-primary/80"
        >
          {source.kind === "pdf" ? "Open the original PDF here." : "Open the original image here."}
        </a>
        {source.kind === "pdf" && (
          <iframe src={`${source.url}#page=${source.page}`} style={{ width: '100%', height: '100vh' }} title="PDF viewer" />
        )}
        {source.kind === "image" && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={source.url} alt={itemName} className="max-w-full" />
        )}
      </div>
    );
  }

  const demo = isDemoMode();
  // In the tour only the citations the fixtures can answer open
  // (lib/demo/citations.ts); the rest render as plain badges, outside the
  // inert layer's exemption, exactly as every badge did before the dialog
  // was let through. "Chunk … not found" behind a badge the tour invites
  // the visitor to press would be worse than a badge that does not open.
  if ((demo && !demoCitationOpenable(chunkId)) || !queryable) {
    return (
      <Badge
        variant="secondary"
        className="mx-1 inline-flex items-center gap-1 text-xs font-normal m-1"
        data-demo-id="chat-citation-closed"
      >
        <span className="max-w-[200px] truncate capitalize">{contextLabel} - {itemName}</span>
        {chunkIndex && <span className="text-muted-foreground">#{parseInt(chunkIndex) + 1}</span>}
      </Badge>
    );
  }

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Badge
          variant="secondary"
          className="mx-1 inline-flex cursor-pointer items-center gap-1 text-xs font-normal hover:bg-secondary/80 m-1"
          title={demo ? undefined : `Source: ${itemName} (Chunk ${parseInt(chunkIndex) + 1})`}
          data-demo-id="chat-citation"
        >
          <span className="max-w-[200px] truncate capitalize">{contextLabel} - {itemName}</span>
          {chunkIndex && <span className="text-muted-foreground">#{parseInt(chunkIndex) + 1}</span>}
        </Badge>
      </DialogTrigger>
      {/* chat-citation-dialog: in the tour, ContentInert lets this dialog operate
          (components/demo/inert-layer.ts); the item link is omitted there because
          it would open the knowledge base in a new tab, outside the tour. */}
      <DialogContent className="max-w-[900px] max-h-[80vh] overflow-y-auto" data-demo-id="chat-citation-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {(itemId && context && !isDemoMode()) ? (
                <Link className="flex items-center gap-1" href={`/data/${context}?item=${itemId}`} target="_blank">
                  <span className="max-w-[400px] truncate hover:underline cursor-pointer">{itemName}</span>
                  <LinkIcon className="size-4" />
                </Link>
              ) : (
                <span className="max-w-[400px] truncate">{itemName}</span>
              )}
            </div>
          </DialogTitle>
        </DialogHeader>

        {loading && <div className="text-sm text-muted-foreground">{demo ? "Lädt …" : "Loading..."}</div>}

        {chunk && (
          <div className="space-y-4">
            <div className="text-sm">
              {preview ? preview : (
                <>
                  {source.state === "unavailable" && (
                    <div
                      className="mb-3 flex items-start gap-2 rounded-md border border-border bg-muted px-3 py-2 text-xs text-muted-foreground"
                      data-testid="citation-source-unavailable"
                    >
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                      <span>The original document could not be loaded. Showing the extracted text instead.</span>
                    </div>
                  )}
                  {/* An original the browser cannot show inline: link it, keep the text. */}
                  {source.state === "ok" && (
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mb-3 block text-sm text-primary underline hover:text-primary/80"
                    >
                      Open the original document here.
                    </a>
                  )}
                  <Response parseIncompleteMarkdown={false}>
                    {chunkPreviewText(chunk.chunk_content)}
                  </Response>
                </>
              )}
            </div>

            {/* The tour shows the passage alone: this table is English and lists raw ids. */}
            {!demo && (
            <table className="w-full border-collapse border border-border text-xs text-muted-foreground mt-4">
              <thead>
                <tr>
                  <th className="px-4 py-2 text-left font-semibold border-b border-border bg-muted/50">Field</th>
                  <th className="px-4 py-2 text-left font-semibold border-b border-border bg-muted/50">Value</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-border">
                  <td className="px-4 py-2">Source</td>
                  <td className="px-4 py-2">{chunk.item_name}</td>
                </tr>
                <tr className="border-b border-border">
                  <td className="px-4 py-2">Chunk #</td>
                  <td className="px-4 py-2">{chunk.chunk_index + 1}</td>
                </tr>
                <tr className="border-b border-border">
                  <td className="px-4 py-2">Item ID</td>
                  <td className="px-4 py-2">{chunk.item_id}</td>
                </tr>
                <tr className="border-b border-border">
                  <td className="px-4 py-2">Item External ID</td>
                  <td className="px-4 py-2">{chunk.item_external_id}</td>
                </tr>
                <tr className="border-b border-border">
                  <td className="px-4 py-2">Created at</td>
                  <td className="px-4 py-2">{chunk.chunk_created_at ? new Date(chunk.chunk_created_at).toLocaleString() : 'N/A'}</td>
                </tr>
                <tr className="border-b border-border">
                  <td className="px-4 py-2">Updated at</td>
                  <td className="px-4 py-2">{chunk.chunk_updated_at ? new Date(chunk.chunk_updated_at).toLocaleString() : 'N/A'}</td>
                </tr>
              </tbody>
            </table>
            )}
          </div>
        )}

        {!loading && !chunk && context && (
          <div className="text-md text-muted-foreground">
            <div className="font-semibold mb-2">{demo ? "Diese Passage ist in der Demo nicht hinterlegt." : `Chunk ${chunkId} not found in context ${context}.`}</div>
            {!demo && (
            <table className="w-full border-collapse border border-border">
              <thead>
                <tr>
                  <th className="px-4 py-2 text-left font-semibold text-sm">Key</th>
                  <th className="px-4 py-2 text-left font-semibold text-sm">Value</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="px-4 py-2 text-sm">Item name</td>
                  <td className="px-4 py-2 text-sm">{itemName}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2 text-sm">Item ID</td>
                  <td className="px-4 py-2 text-sm">{itemId}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2 text-sm">Chunk ID</td>
                  <td className="px-4 py-2 text-sm">{chunkId}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2 text-sm">Chunk index</td>
                  <td className="px-4 py-2 text-sm">{chunkIndex}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2 text-sm">Context</td>
                  <td className="px-4 py-2 text-sm">{context}</td>
                </tr>
              </tbody>
            </table>
            )}
          </div>
        )}

        {!context && (
          <div className="text-sm text-muted-foreground">Context {context} not available.</div>
        )}

        {/* Hidden in demo mode. This archives an item for every user of the
            deployment, and the demo tour is a public lead-generation asset that
            invites an anonymous visitor to open a citation — so the visitor
            would be one confirm away from a global admin action on someone
            else's data. The demo transport almost certainly no-ops the
            mutation, but "almost certainly" is the wrong standard for a
            destructive control, and an unmapped operation would surface here as
            a plausible-looking failure rather than a refusal. */}
        {itemId && !isDemoMode() && (
          <div className="border-t pt-4 mt-2 space-y-3">
            <div className="flex items-start gap-2 text-xs text-muted-foreground">
              <AlertTriangle className="size-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                Deactivating archives this item globally — it will no longer appear in any
                user&apos;s chat or search results.
              </span>
            </div>
            <Button
              variant={deactivated ? 'outline' : 'destructive'}
              size="sm"
              onClick={() => setConfirmDeactivateOpen(true)}
              disabled={deactivating || deactivated}
            >
              {deactivated ? 'Deactivated' : deactivating ? 'Deactivating…' : 'Deactivate this source'}
            </Button>
            <ConfirmDialog
              open={confirmDeactivateOpen}
              onOpenChange={setConfirmDeactivateOpen}
              title="Deactivate this source?"
              description={`This archives "${itemName}" globally — it will no longer appear in any user's chat or search results.`}
              confirmLabel="Deactivate"
              variant="destructive"
              onConfirm={handleDeactivate}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

const components = {
  // Custom component to render citation markers as badges
  'cite-marker-knowledge-source': ({ node }: { node?: any }) => {
    const dataCitation = node?.properties?.['dataCitation'] as string | undefined;

    if (!dataCitation) {
      return null;
    }

    try {
      const citationContent = decodeURIComponent(dataCitation);
      // Each cite-marker contains a single citation in format:
      // item_name|item_id|chunk_id|chunk_index|context.
      // Memory recall cites with quoted values ({item_name: "…", context:
      // "agent_memory_context"}) and the renderer's field regex keeps the
      // quotes; a quoted context cannot name a GraphQL field, so they go.
      const citeParts = citationContent.split('|').map((part) => part.trim().replace(/^["']+|["']+$/g, ''));

      if (citeParts.length >= 5) {
        // Extract just the filename from the path if it includes slashes
        const itemName = citeParts[0].split('/').pop() || citeParts[0];
        const itemId = citeParts[1];
        const chunkId = citeParts[2];
        const chunkIndex = citeParts[3];
        const context = citeParts[4];

        return (
          <KnowledgeSourceCitationBadge
            context={context?.trim()}
            itemName={itemName?.trim()}
            itemId={itemId?.trim()}
            chunkId={chunkId?.trim()}
            chunkIndex={chunkIndex?.trim()}
          />
        );
      }

      return null;
    } catch (error) {
      console.error('Error parsing citation:', error);
      return null;
    }
  },
  'cite-marker-web-search': ({ node }: { node?: any }) => {
    const dataCitation = node?.properties?.['dataCitation'] as string | undefined;

    if (!dataCitation) {
      return null;
    }

    try {
      const citationContent = decodeURIComponent(dataCitation);
      // Each cite-marker contains a single citation in format:
      // url⟪⟫title⟪⟫snippet (using ⟪⟫ as delimiter to handle commas and pipes in content)
      const citeParts = citationContent.split('⟪⟫');

      if (citeParts.length >= 3) {
        const url = citeParts[0];
        const title = citeParts[1];
        const snippet = citeParts[2];

        return (
          <WebSearchCitationBadge
            url={url?.trim()}
            title={title?.trim()}
            snippet={snippet?.trim()}
          />
        );
      }

      return null;
    } catch (error) {
      console.error('Error parsing citation:', error);
      return null;
    }
  },
  ol: ({ node, children, className, ...props }) => (
    <ol className={cn('ml-4 list-outside list-decimal', className)} {...props}>
      {children}
    </ol>
  ),
  li: ({ node, children, className, ...props }) => (
    <li className={cn('py-1', className)} {...props}>
      {children}
    </li>
  ),
  ul: ({ node, children, className, ...props }) => (
    <ul className={cn('ml-4 list-outside list-disc', className)} {...props}>
      {children}
    </ul>
  ),
  hr: ({ node, className, ...props }) => (
    <hr className={cn('my-6 border-border', className)} {...props} />
  ),
  strong: ({ node, children, className, ...props }) => (
    <span className={cn('font-semibold', className)} {...props}>
      {children}
    </span>
  ),
  a: ({ node, ...props }) => <ShareLinkAnchor {...props} />,
  h1: ({ node, children, className, ...props }) => (
    <h1
      className={cn('mt-6 mb-2 font-semibold text-3xl', className)}
      {...props}
    >
      {children}
    </h1>
  ),
  h2: ({ node, children, className, ...props }) => (
    <h2
      className={cn('mt-6 mb-2 font-semibold text-2xl', className)}
      {...props}
    >
      {children}
    </h2>
  ),
  h3: ({ node, children, className, ...props }) => (
    <h3 className={cn('mt-6 mb-2 font-semibold text-xl', className)} {...props}>
      {children}
    </h3>
  ),
  h4: ({ node, children, className, ...props }) => (
    <h4 className={cn('mt-6 mb-2 font-semibold text-lg', className)} {...props}>
      {children}
    </h4>
  ),
  h5: ({ node, children, className, ...props }) => (
    <h5
      className={cn('mt-6 mb-2 font-semibold text-base', className)}
      {...props}
    >
      {children}
    </h5>
  ),
  h6: ({ node, children, className, ...props }) => (
    <h6 className={cn('mt-6 mb-2 font-semibold text-sm', className)} {...props}>
      {children}
    </h6>
  ),
  table: ({ node, children, className, ...props }) => (
    <div className="my-4 overflow-x-auto">
      <table
        className={cn('w-full border-collapse border border-border', className)}
        {...props}
      >
        {children}
      </table>
    </div>
  ),
  thead: ({ node, children, className, ...props }) => (
    <thead className={cn('bg-muted/50', className)} {...props}>
      {children}
    </thead>
  ),
  tbody: ({ node, children, className, ...props }) => (
    <tbody className={cn('divide-y divide-border', className)} {...props}>
      {children}
    </tbody>
  ),
  tr: ({ node, children, className, ...props }) => (
    <tr className={cn('border-border border-b', className)} {...props}>
      {children}
    </tr>
  ),
  th: ({ node, children, className, ...props }) => (
    <th
      className={cn('px-4 py-2 text-left font-semibold text-sm', className)}
      {...props}
    >
      {children}
    </th>
  ),
  td: ({ node, children, className, ...props }) => (
    <td className={cn('px-4 py-2 text-sm', className)} {...props}>
      {children}
    </td>
  ),
  blockquote: ({ node, children, className, ...props }) => (
    <blockquote
      className={cn(
        'my-4 border-muted-foreground/30 border-l-4 pl-4 text-muted-foreground italic',
        className
      )}
      {...props}
    >
      {children}
    </blockquote>
  ),
  code: ({ node, className, ...props }) => {
    const inline = node?.position?.start.line === node?.position?.end.line;

    if (!inline) {
      return <code className={className} {...props} />;
    }

    return (
      <code
        className={cn(
          'rounded bg-muted px-1.5 py-0.5 font-mono text-sm',
          className
        )}
        {...props}
      />
    );
  },
  pre: ({ node, className, children }) => {
    let language = 'javascript';

    if (typeof node?.properties?.className === 'string') {
      language = node.properties.className.replace('language-', '');
    }

    // Extract code content from children safely
    let code = '';
    if (
      isValidElement(children) &&
      children.props &&
      typeof (children.props as { children?: unknown }).children === 'string'
    ) {
      code = (children.props as { children: string }).children;
    } else if (typeof children === 'string') {
      code = children;
    }

    return (
      <CodeBlock
        className={cn('my-4 h-auto', className)}
        code={code}
        language={language as BundledLanguage}
      >
        <CodeBlockCopyButton
          onError={() => console.error('Failed to copy code to clipboard')}
        />
      </CodeBlock>
    );
  },
};

type MarkdownPassProps = {
  options?: Options;
  children: Options['children'];
  allowedImagePrefixes?: ResponseProps['allowedImagePrefixes'];
  allowedLinkPrefixes?: ResponseProps['allowedLinkPrefixes'];
  defaultOrigin?: ResponseProps['defaultOrigin'];
};

/** The single markdown pipeline shared by the whole-document and chunked paths. */
const MarkdownPass = ({
  options,
  children,
  allowedImagePrefixes,
  allowedLinkPrefixes,
  defaultOrigin,
}: MarkdownPassProps) => (
  <HardenedMarkdown
    allowedImagePrefixes={allowedImagePrefixes ?? ['*']}
    allowedLinkPrefixes={allowedLinkPrefixes ?? ['*']}
    components={components as any}
    defaultOrigin={defaultOrigin}
    rehypePlugins={[rehypeRaw as any, rehypeKatex]}
    remarkPlugins={[remarkGfm, remarkMath]}
    {...options}
  >
    {children}
  </HardenedMarkdown>
);

// Memoized per block: only the block whose text changed (the growing last
// one, during streaming) re-parses. The remaining props are static per call
// site, so comparing the text is sufficient.
const MemoizedMarkdownBlock = memo(
  MarkdownPass,
  (prevProps, nextProps) => prevProps.children === nextProps.children
);

export const Response = memo(
  ({
    className,
    options,
    children,
    allowedImagePrefixes,
    allowedLinkPrefixes,
    defaultOrigin,
    parseIncompleteMarkdown: shouldParseIncompleteMarkdown = true,
    chunked = false,
    ...props
  }: ResponseProps) => {
    const blocks = useMemo(
      () =>
        chunked && typeof children === 'string'
          ? parseMarkdownIntoBlocks(children)
          : null,
      [chunked, children]
    );

    if (blocks) {
      return (
        <div
          className={cn(
            'size-full [&>*:first-child]:mt-0 [&>*:last-child]:mb-0',
            className
          )}
          {...props}
        >
          {blocks.map((block, index) => (
            <MemoizedMarkdownBlock
              key={index}
              options={options}
              allowedImagePrefixes={allowedImagePrefixes}
              allowedLinkPrefixes={allowedLinkPrefixes}
              defaultOrigin={defaultOrigin}
            >
              {/* Incomplete tokens can only exist at the streaming tail. */}
              {index === blocks.length - 1 && shouldParseIncompleteMarkdown
                ? parseIncompleteMarkdown(block)
                : block}
            </MemoizedMarkdownBlock>
          ))}
        </div>
      );
    }

    // Parse the children to remove incomplete markdown tokens if enabled
    const parsedChildren =
      typeof children === 'string' && shouldParseIncompleteMarkdown
        ? parseIncompleteMarkdown(children)
        : children;

    return (
      <div
        className={cn(
          'size-full [&>*:first-child]:mt-0 [&>*:last-child]:mb-0',
          className
        )}
        {...props}
      >
        <MarkdownPass
          options={options}
          allowedImagePrefixes={allowedImagePrefixes}
          allowedLinkPrefixes={allowedLinkPrefixes}
          defaultOrigin={defaultOrigin}
        >
          {parsedChildren}
        </MarkdownPass>
      </div>
    );
  },
  (prevProps, nextProps) => prevProps.children === nextProps.children
);

Response.displayName = 'Response';
