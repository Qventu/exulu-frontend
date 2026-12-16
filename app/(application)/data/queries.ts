/** Operations for the Knowledge library, workspaces and item editor. */

import { gql } from "@apollo/client";

/** When `true`, GET_ITEM_BY_ID supports `chunks(page, limit)` arguments.
 *  Until shipped: chunks come back inline, paginated client-side. */
export const KNOWLEDGE_ITEM_CHUNKS_PAGINATED_SUPPORTED = false;

/** When `true`, the `context_folders` core table exists and the Knowledge
 *  list groups contexts into admin-managed folders. When `false`: no folder
 *  request is fired and the page renders the flat list exactly as before.
 *  Build-time constant (not an env var): the backend with the
 *  `context_folders` table (exulu-backend develop ≥ 8ce1333) must be deployed
 *  before a frontend image built from this value ships. Flip back to `false`
 *  only to ship a frontend ahead of that backend. */
export const KNOWLEDGE_CONTEXT_FOLDERS_SUPPORTED = true;

// ---------------------------------------------------------------------------
// GraphQL field sets — kept in lock-step with queries/queries.ts.
// ---------------------------------------------------------------------------

export const PAGINATION_POSTFIX = "_itemsPagination";
export const CREATE_ONE_POSTFIX = "_itemsCreateOne";

const CONTEXT_FIELDS = `
    id
    name
    description
    embedder {
      model
      queue
    }
    slug
    active
    fields
    configuration
    processor {
      name
      description
      queue
      trigger
      timeoutInSeconds
      generateEmbeddings
    }
    sources {
      id
      name
      description
      config {
        params {
          name
          description
          default
        }
        schedule
        queue
        retries
        backoff {
          type
          delay
        }
      }
    }
`;

const ITEM_FIELDS = (fields: string[]) => `
id
name
description
tags
external_id
createdAt
embeddings_updated_at
last_processed_at
chunks_count
updatedAt
rights_mode
RBAC {
  type
  users {
    id
    rights
  }
  roles {
    id
    rights
  }
}
${fields.join("\n")}
`;

// ---------------------------------------------------------------------------
// Library queries (server-fetched on /data).
// ---------------------------------------------------------------------------

const HEALTH_FIELDS = `
  management { canEdit revision chunker cover }
  item_count stuck_count last_updated_at indexing_count
`;
const AGENTS_FIELD = `knowledgeAgents {id name active model contexts}`;
export const GET_LIBRARY = gql`
  query KnowledgeLibrary {
    contexts {items {id name description slug embedder {model} ${HEALTH_FIELDS}}}
    ${AGENTS_FIELD}
  }
`;
export const GET_WORKSPACE = gql`
  query KnowledgeWorkspace($id: ID!) {
    contextById(id:$id){id ${HEALTH_FIELDS} indexing_ids review_items {id name}}
    ${AGENTS_FIELD}
  }
`;

export const GET_CONTEXTS = gql`
  query GetContexts {
    contexts {
      items {
        ${CONTEXT_FIELDS}
      }
    }
  }
`;

export const GET_CONTEXT_BY_ID = gql`
  query GetContextById($id: ID!) {
    contextById(id: $id) {
      ${CONTEXT_FIELDS}
    }
  }
`;

// In-flight pipeline jobs for ONE item (knowledge V2 KB-7). job_results now
// carries indexed item + type columns and a "waiting" row written at enqueue
// time, so this one indexed query tells us which stages are queued/running
// for an item — and it survives a page refresh (unlike scanning the live
// BullMQ queue). `state in [waiting, active, delayed]` = not yet terminal.
export const GET_ITEM_ACTIVE_JOBS = gql`
  query GetItemActiveJobs($item: String!, $states: [String]) {
    job_resultsPagination(
      page: 1
      limit: 100
      filters: [{ item: { eq: $item }, state: { in: $states } }]
    ) {
      items {
        id
        type
        state
      }
    }
  }
`;

// Pipeline-health aggregates (knowledge V2 KB-3/KB-4). Kept separate from
// CONTEXT_FIELDS so the workspace's context fetch never triggers the
// (lazy, but non-zero) server-side count queries — only the Pipeline tab's
// health overview requests these.
export const GET_CONTEXT_HEALTH = gql`
  query GetContextHealth($id: ID!) {
    contextById(id: $id) {
      id
      item_count
      chunk_total
      stuck_count
      stale_count
    }
  }
`;

// ---------------------------------------------------------------------------
// Context icons — a single shared platform_configurations row maps
// { [contextId]: glyphName } so admins can give each knowledge base a
// recognizable Fluent Emoji icon in the library list. Reuses the generic
// key-value store (same collection as theme_config / image styles); no Context
// schema change needed. Distinct operation names avoid colliding with the
// monolith's platform_configuration documents.
// ---------------------------------------------------------------------------

/** The one platform_configurations row this feature reads/writes. */
export const CONTEXT_ICONS_CONFIG_KEY = "knowledge_context_icons";

const CONTEXT_ICONS_FIELDS = `
  id
  config_key
  config_value
`;

export const GET_CONTEXT_ICONS = gql`
  query GetContextIcons($config_key: FilterOperatorString!) {
    platform_configurationsPagination(page: 1, limit: 1, filters: { config_key: $config_key }) {
      items {
        ${CONTEXT_ICONS_FIELDS}
      }
    }
  }
`;

export const CREATE_CONTEXT_ICONS = gql`
  mutation CreateContextIcons($data: platform_configurationInput!) {
    platform_configurationsCreateOne(input: $data) {
      item {
        ${CONTEXT_ICONS_FIELDS}
      }
    }
  }
`;

export const UPDATE_CONTEXT_ICONS = gql`
  mutation UpdateContextIcons($id: ID!, $data: platform_configurationInput!) {
    platform_configurationsUpdateOneById(id: $id, input: $data) {
      item {
        ${CONTEXT_ICONS_FIELDS}
      }
    }
  }
`;

// ---------------------------------------------------------------------------
// Context folders — admin-managed grouping of knowledge bases on the
// Knowledge page (work item 2.11 follow-up). Backed by a new core table,
// `context_folders` (id, name, description, icon, sort_order, context_ids),
// exposed through the platform's generic CRUD the same way `context_icons`
// above reuses `platform_configurations` — except this feature gets its own
// table rather than sharing a key-value row, since a folder has real fields
// (name, icon, sort order) an admin edits directly rather than a single JSON
// blob. Generic naming mirrored from that precedent: `<plural>Pagination` /
// `<plural>CreateOne` / `<plural>UpdateOneById` / `<plural>RemoveOneById`,
// input type `<singular>Input`.
//
// Verified against the backend SDL (src/graphql/schemas/index.ts:777,:989):
// `<plural>CreateOne` and `<plural>UpdateOneById` both return
// `<singular>MutationPayload { item { … } job }` — so both wrap the row in
// `item`, matching CREATE_CONTEXT_ICONS / UPDATE_CONTEXT_ICONS above.
// `<plural>RemoveOneById` returns the row directly, hence `{ id }` below
// with no wrapper.
// ---------------------------------------------------------------------------

export const CONTEXT_FOLDER_FIELDS = `id name description icon sort_order context_ids parent_id`;

export const MOVE_KNOWLEDGE_BASE = gql`
  mutation MoveKnowledgeBase($contextId: ID!, $folderId: ID) {
    moveKnowledgeBase(contextId: $contextId, folderId: $folderId)
  }
`;

// Fetch parents and children together. Ordering happens in sortFolders.
export const GET_CONTEXT_FOLDERS = gql`
  query GetContextFolders {
    context_foldersPagination(page: 1, limit: 10000) {
      items {
        ${CONTEXT_FOLDER_FIELDS}
      }
    }
  }
`;

export const CREATE_CONTEXT_FOLDER = gql`
  mutation CreateContextFolder($input: context_folderInput!) {
    context_foldersCreateOne(input: $input) {
      item {
        ${CONTEXT_FOLDER_FIELDS}
      }
    }
  }
`;

export const UPDATE_CONTEXT_FOLDER = gql`
  mutation UpdateContextFolder($id: ID!, $input: context_folderInput!) {
    context_foldersUpdateOneById(id: $id, input: $input) {
      item {
        ${CONTEXT_FOLDER_FIELDS}
      }
    }
  }
`;

export const DELETE_CONTEXT_FOLDER = gql`
  mutation DeleteContextFolder($id: ID!) {
    context_foldersRemoveOneById(id: $id) {
      id
    }
  }
`;

// ---------------------------------------------------------------------------
// Per-user item pins — Favourites + Recently Viewed (cross-context).
//
// Both lists live as JSON arrays on the `users` row (favourite_items already
// existed; recently_viewed_items is new) and are written through the generic
// usersUpdateOne mutation — the exact mechanism /projects favourites use. Ids
// are stored as global "<contextId>/<itemId>" strings, most-recent / most-
// recently-added first. Names are resolved live (GET_ITEMS with an id-in
// filter, one query per distinct context) so /data needs no denormalized copy.
//
// The GET also reads the recents array in the same round-trip, hence the
// broader-than-the-name selection.
// ---------------------------------------------------------------------------

/**
 * Re-anchors the shared pin stores to the backend on mount (narrowed read of
 * the monolith's `userById` root, distinct operation name, read-only). The
 * UserContext snapshot is fetched once per login and never refreshed, so
 * without this the full-array write below could clobber pins set elsewhere
 * since login. Mirrors GET_USER_FAVOURITE_PROJECTS in /projects.
 */
export const GET_USER_CONTEXT_ITEM_FAVOURITES = gql`
  query GetUserContextItemFavourites($id: ID!) {
    userById(id: $id) {
      id
      favourite_items
      recently_viewed_items
    }
  }
`;

/**
 * Full-array write of the favourites list via the generic usersUpdateOne (json
 * fields are JSON-stringified server-side). Mirrors UpdateUserFavouriteProjects
 * in /projects.
 *
 * NB: favourites and recents are written by SEPARATE single-column mutations
 * on purpose. A combined mutation referencing both `$favourite_items` and
 * `$recently_viewed_items` would send the omitted variable as null (GraphQL
 * fills absent variables with null), and usersUpdateOne would then wipe that
 * column — so a favourites toggle would clobber recents and vice-versa.
 */
export const UPDATE_USER_CONTEXT_ITEM_FAVOURITES = gql`
  mutation UpdateUserContextItemFavourites(
    $id: Float!
    $favourite_items: JSON
  ) {
    usersUpdateOne(
      input: { favourite_items: $favourite_items }
      where: { id: { eq: $id } }
    ) {
      item {
        id
        favourite_items
      }
    }
  }
`;

/** Full-array write of the recents list (sibling of the favourites write — see
 *  that mutation's note on why the two columns are written separately). */
export const UPDATE_USER_RECENTLY_VIEWED_ITEMS = gql`
  mutation UpdateUserRecentlyViewedItems(
    $id: Float!
    $recently_viewed_items: JSON
  ) {
    usersUpdateOne(
      input: { recently_viewed_items: $recently_viewed_items }
      where: { id: { eq: $id } }
    ) {
      item {
        id
        recently_viewed_items
      }
    }
  }
`;

/**
 * Resolves a set of item ids within ONE context to display fields (id + name),
 * issued once per distinct context by the pin hooks. Reuses the items
 * pagination root with an `id IN` filter; `id` is a text field so
 * FilterOperatorString.in applies. `limit` is the id count (≤ a handful).
 */
export const GET_ITEMS_BY_IDS = (context: string) => {
  return gql`
    query ${context}ByIds($ids: [String], $limit: Int!) {
      ${context}${PAGINATION_POSTFIX}(page: 1, limit: $limit, filters: [{ id: { in: $ids } }]) {
        items {
          id
          name
          external_id
        }
      }
    }
  `;
};

export const GET_ITEMS_BY_EXTERNAL_IDS = (context: string) => {
  return gql`
    query ${context}ByExternalIds($ids: [String], $limit: Int!) {
      ${context}${PAGINATION_POSTFIX}(page: 1, limit: $limit, filters: [{ external_id: { in: $ids } }]) {
        items {
          id
          external_id
        }
      }
    }
  `;
};

// ---------------------------------------------------------------------------
// Per-context item operations.
// ---------------------------------------------------------------------------

export const GET_ITEMS = (context: string, fields: string[]) => {
  const upperCaseContext = context.charAt(0).toUpperCase() + context.slice(1);
  return gql`
    query ${context}Pagination($page: Int!, $limit: Int!, $filters: [Filter${upperCaseContext}_items], $sort: SortBy = { field: "updatedAt", direction: DESC }) {
      ${context}${PAGINATION_POSTFIX}(page: $page, limit: $limit, filters: $filters, sort: $sort) {
        pageInfo {
          pageCount
          itemCount
          currentPage
          hasPreviousPage
          hasNextPage
        }
        items {
          ${ITEM_FIELDS(fields)}
        }
      }
    }
  `;
};

export const PROCESS_ITEM = (context: string) => gql`
  mutation ProcessItem${context}($item: ID!) {
    ${context}_itemsProcessItem(item: $item) {
      message
      results
      jobs
    }
  }
`;

export const PROCESS_ITEMS = (context: string) => {
  const upperCaseContext = context.charAt(0).toUpperCase() + context.slice(1);
  return gql`
    mutation ${context}ProcessItems($limit: Int!, $filters: [Filter${upperCaseContext}_items], $sort: SortBy = { field: "updatedAt", direction: DESC }) {
      ${context}_itemsProcessItems(limit: $limit, filters: $filters, sort: $sort) {
        message
        results
        jobs
      }
    }
  `;
};

export const GET_ITEM_BY_ID = (
  context: string,
  fields: string[],
  chunks = false,
) => gql`
  query ${context}ById($id: ID!) {
    ${context}_itemsById(id: $id) {
      ${ITEM_FIELDS(fields)}
      ${chunks ? "chunks { chunk_content chunk_source chunk_index chunk_id chunk_created_at chunk_updated_at chunk_metadata }" : ""}
    }
  }
`;

export const CREATE_ITEM = (context: string, fields?: string[]) => gql`
  mutation CreateOne${context}($input: ${context}_itemsInput!) {
    ${context}_itemsCreateOne(input: $input) {
      item {
        id
        name
        description
        ${fields?.length ? fields.join("\n") : ""}
      }
      job
    }
  }
`;

export const DELETE_CHUNKS = (context: string) => {
  const upperCaseContext = context.charAt(0).toUpperCase() + context.slice(1);
  return gql`
    mutation DeleteChunks${context}($where: [Filter${upperCaseContext}_items], $limit: Int) {
      ${context}_itemsDeleteChunks(where: $where, limit: $limit) {
        items
        jobs
      }
    }
  `;
};

export const GENERATE_CHUNKS = (context: string) => {
  const upperCaseContext = context.charAt(0).toUpperCase() + context.slice(1);
  return gql`
    mutation GenerateChunks${context}($where: [Filter${upperCaseContext}_items], $limit: Int) {
      ${context}_itemsGenerateChunks(where: $where, limit: $limit) {
        items
        jobs
      }
    }
  `;
};

export const EXECUTE_SOURCE = (context: string) => gql`
  mutation ExecuteSource${context}($source: ID!, $inputs: JSON!) {
    ${context}_itemsExecuteSource(source: $source, inputs: $inputs) {
      message
      jobs
      items
    }
  }
`;

export const UPDATE_ITEM = (context: string) => gql`
  mutation UpdateOneById${context}($id: ID!, $input: ${context}_itemsInput!) {
    ${context}_itemsUpdateOneById(id: $id, input: $input) {
      item {
        id
      }
      job
    }
  }
`;

export const BULK_UPDATE_ITEM_RBAC = (context: string) => gql`
  mutation BulkUpdateRBAC${context}(
    $ids: [ID!]!
    $rights_mode: String!
    $rbac: RBACInput
  ) {
    ${context}_itemsBulkUpdateRBAC(ids: $ids, rights_mode: $rights_mode, RBAC: $rbac) {
      message
      itemCount
    }
  }
`;

export const DELETE_ITEM = (context: string, fields: string[]) => gql`
  mutation DeleteOneById${context}($id: ID!) {
    ${context}_itemsRemoveOneById(id: $id) {
      id
      ${fields.join("\n")}
    }
  }
`;

// ---------------------------------------------------------------------------
// Queue ops — copied verbatim from queries/queries.ts:2313-2394. Pipeline
// tab's per-stage QueuePanel consumes these via the shared widget; no
// schema additions are needed.
// ---------------------------------------------------------------------------

export const GET_QUEUE = gql`
  query GetQueue($queue: QueueEnum!) {
    queue(queue: $queue) {
      name
      concurrency {
        worker
        queue
      }
      timeoutInSeconds
      ratelimit
      isMaxed
      isPaused
      jobs {
        paused
        completed
        failed
        waiting
        active
        delayed
      }
    }
  }
`;

export const GET_JOBS = gql`
  query GetJobs(
    $queue: QueueEnum!
    $statusses: [JobStateEnum!]
    $page: Int
    $limit: Int
  ) {
    jobs(queue: $queue, statusses: $statusses, page: $page, limit: $limit) {
      items {
        name
        id
        returnvalue
        stacktrace
        failedReason
        processedOn
        finishedOn
        attemptsMade
        state
        data
        timestamp
      }
      pageInfo {
        pageCount
        itemCount
        currentPage
        hasPreviousPage
        hasNextPage
      }
    }
  }
`;

export const DELETE_JOB = gql`
  mutation DeleteJob($queue: QueueEnum!, $id: String!) {
    deleteJob(queue: $queue, id: $id) {
      success
    }
  }
`;

export const PAUSE_QUEUE = gql`
  mutation PauseQueue($queue: QueueEnum!) {
    pauseQueue(queue: $queue) {
      success
    }
  }
`;

export const RESUME_QUEUE = gql`
  mutation ResumeQueue($queue: QueueEnum!) {
    resumeQueue(queue: $queue) {
      success
    }
  }
`;

export const DRAIN_QUEUE = gql`
  mutation DrainQueue($queue: QueueEnum!) {
    drainQueue(queue: $queue) {
      success
    }
  }
`;

// ---------------------------------------------------------------------------
// Embedder settings — the per-context embedding model admin control
// (context-embedder-settings plan, Task 6). The mutation's `info` omits
// dimensionality/chunkCount (only the query resolver computes those);
// useEmbedderSettings refetches GET_EMBEDDER_INFO after a successful
// SET_EMBEDDER to keep them current.
// ---------------------------------------------------------------------------

export const GET_EMBEDDER_INFO = (context: string) => gql`
  query EmbedderInfo${context} {
    ${context}_itemsEmbedderInfo {
      effectiveModel
      source
      databaseModel
      codeModel
      databaseQueue
      dimensionality
      chunkCount
    }
  }
`;

export const SET_EMBEDDER = (context: string) => gql`
  mutation SetEmbedder${context}($model: String, $queue: String) {
    ${context}_itemsSetEmbedder(model: $model, queue: $queue) {
      info {
        effectiveModel
        source
        databaseModel
        codeModel
        databaseQueue
        dimensionality
        chunkCount
      }
      rebuild
      itemsQueued
    }
  }
`;

export const GET_AVAILABLE_EMBEDDING_MODELS = gql`
  query AvailableEmbeddingModels {
    availableEmbeddingModels {
      model
      dimensionality
      maxChunkSize
      maxBatchSize
    }
  }
`;

/** Registered BullMQ queues (backend Query.queues), reused here for the
 *  embedder queue picker — there is no separate availableEmbedderQueues field. */
export const GET_AVAILABLE_QUEUES = gql`
  query AvailableEmbedderQueues {
    queues {
      name
    }
  }
`;

// Separate from the normal context reads so older servers can still browse
// the library while the registry is being rolled out.
export const KNOWLEDGE_BASE_OPTIONS = gql`
  query KnowledgeBaseOptions {
    knowledgeBaseOptions {
      filesEnabled
      models
      queues
      defaultQueue
      chunkers
    }
  }
`;

export const KNOWLEDGE_BASE_DEFINITION = gql`
  query KnowledgeBaseDefinition($id: ID!) {
    knowledgeBaseOptions {
      filesEnabled
    }
    contextById(id: $id) {
      id
      name
      description
      fields
      management {
        canEdit
        revision
        chunker
        cover
      }
      embedder {
        model
        queue
      }
    }
  }
`;

export const CREATE_KNOWLEDGE_BASE = gql`
  mutation CreateKnowledgeBase($input: CreateKnowledgeBaseInput!) {
    createKnowledgeBase(input: $input)
  }
`;

export const UPDATE_KNOWLEDGE_BASE = gql`
  mutation UpdateKnowledgeBase($input: UpdateKnowledgeBaseInput!) {
    updateKnowledgeBase(input: $input)
  }
`;
