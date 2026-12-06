"use client";

/**
 * External tab — accounts of the companion server (type "external"). They are
 * kept off the Users tab; reset password, team change and delete come from the
 * shared UserDetailPanel.
 */

import type { ColumnDef } from "@tanstack/react-table";
import { useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";

import { DataTable, type PageInfo } from "@/components/primitives/data-table";
import { ListDetail } from "@/components/primitives/list-detail";
import { RelativeTime } from "@/components/primitives/relative-time";
import { Toolbar } from "@/components/primitives/toolbar";
import { releasedByTeam } from "@/lib/api/companion";
import { useReleasedArtifacts } from "@/lib/companion/use-companion";
import type { User } from "@EXULU_SHARED/models/user";

import { useRemoveUsers, useTeamsQuery, useUsersQuery } from "../hooks";
import { AddExternalUserDialog } from "./add-external-user-dialog";
import { UserDetailPanel } from "./user-detail-panel";

export interface ExternalTabProps {
  viewerId: string | number | undefined;
  viewerIsSuperAdmin: boolean;
  addOpen: boolean;
  onAddOpenChange: (open: boolean) => void;
}

const PARAM_SEARCH = "externalQ";

type ExternalUser = User & { last_used?: string | null };

export function ExternalTab({
  viewerId,
  viewerIsSuperAdmin,
  addOpen,
  onAddOpenChange,
}: ExternalTabProps) {
  const t = useTranslations("access.external");
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlSearch = searchParams.get(PARAM_SEARCH) ?? "";

  const setSearch = React.useCallback(
    (value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (value) params.set(PARAM_SEARCH, value);
      else params.delete(PARAM_SEARCH);
      const query = params.toString();
      router.replace(query ? `?${query}` : "?", { scroll: false });
    },
    [router, searchParams],
  );

  const filters = React.useMemo(() => ({ email: urlSearch }), [urlSearch]);
  const { users, pageInfo, loading, error, refetch, setPage } = useUsersQuery(
    filters,
    "external",
  );
  const teamsQuery = useTeamsQuery();
  const released = useReleasedArtifacts(viewerIsSuperAdmin);
  const removeUsers = useRemoveUsers();

  const teamNameById = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const team of teamsQuery.teams ?? []) map.set(String(team.id), team.name);
    return map;
  }, [teamsQuery.teams]);
  const artifactsByTeam = React.useMemo(
    () => releasedByTeam(released.items ?? []),
    [released.items],
  );

  const [selectedUserId, setSelectedUserId] = React.useState<
    string | number | null
  >(null);
  const selectedUser = React.useMemo(
    () => users?.find((u) => String(u.id) === String(selectedUserId)) ?? null,
    [users, selectedUserId],
  );

  const columns = React.useMemo<ColumnDef<User>[]>(() => {
    const cols: ColumnDef<User>[] = [
      {
        id: "email",
        header: t("columns.email"),
        cell: ({ row }) => (
          <span className="max-w-[260px] truncate font-medium">
            {row.original.email}
          </span>
        ),
      },
      {
        id: "team",
        header: t("columns.team"),
        cell: ({ row }) => {
          const id = row.original.team;
          if (!id) return <span className="text-muted-foreground">—</span>;
          return (
            <span className="truncate text-sm">
              {teamNameById.get(String(id)) ?? id}
            </span>
          );
        },
      },
    ];
    if (viewerIsSuperAdmin) {
      cols.push({
        id: "artifacts",
        header: t("columns.artifacts"),
        cell: ({ row }) => {
          const names = row.original.team
            ? artifactsByTeam.get(String(row.original.team))
            : undefined;
          return (
            <span className="truncate text-sm">
              {names && names.length > 0 ? names.join(", ") : "—"}
            </span>
          );
        },
      });
    }
    cols.push({
      id: "lastLogin",
      header: t("columns.lastLogin"),
      cell: ({ row }) => {
        const value = (row.original as ExternalUser).last_used;
        if (!value) {
          return (
            <span className="text-sm text-muted-foreground">{t("never")}</span>
          );
        }
        return (
          <RelativeTime date={value} className="text-sm text-muted-foreground" />
        );
      },
    });
    return cols;
  }, [t, teamNameById, artifactsByTeam, viewerIsSuperAdmin]);

  return (
    <div className="flex flex-col gap-4">
      <Toolbar
        search={{
          value: urlSearch,
          onChange: setSearch,
          placeholder: t("searchPlaceholder"),
        }}
        onResetFilters={urlSearch ? () => setSearch("") : undefined}
      />
      <ListDetail<User>
        detailPresentation="sheet"
        items={users}
        selected={selectedUser}
        onSelect={(item) => setSelectedUserId(item ? item.id : null)}
        getItemId={(item) => String(item.id)}
        detailTitle={(item) => item.email}
        detail={(item) => (
          <UserDetailPanel
            user={item}
            viewerId={viewerId}
            viewerIsSuperAdmin={viewerIsSuperAdmin}
            variant="external"
            teamExcludeNames={
              String(teamNameById.get(String(item.team)) ?? "").toLowerCase() ===
              "external"
                ? []
                : ["external"]
            }
            onDelete={async (id) => {
              const result = await removeUsers([{ id, email: item.email }]);
              if (result.errors.length > 0) {
                throw new Error(result.errors[0].message);
              }
            }}
            onDeleted={() => setSelectedUserId(null)}
          />
        )}
        list={
          <DataTable<User>
            columns={columns}
            data={users}
            loading={loading}
            error={
              error && !users
                ? { message: error.message, onRetry: () => refetch() }
                : null
            }
            pagination={
              pageInfo
                ? { pageInfo: pageInfo as PageInfo, onPageChange: setPage }
                : undefined
            }
            onRowClick={(row) => setSelectedUserId(row.id)}
            getRowId={(row) => String(row.id)}
            empty={{ title: t("empty") }}
            mobileCard={(row) => (
              <div className="flex min-w-0 flex-col gap-1">
                <span className="min-w-0 truncate font-medium">{row.email}</span>
                <p className="truncate text-xs text-muted-foreground">
                  {row.team ? (teamNameById.get(String(row.team)) ?? row.team) : "—"}
                </p>
              </div>
            )}
          />
        }
      />
      <AddExternalUserDialog open={addOpen} onOpenChange={onAddOpenChange} />
    </div>
  );
}
