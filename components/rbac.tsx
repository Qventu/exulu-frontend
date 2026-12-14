
import {
  GET_USER_ROLES,
  GET_TEAMS,
  GET_USERS,
  GET_USER_BY_ID
} from "@/queries/queries";
import { useState, useEffect, useCallback } from "react";
import { useApolloClient, useQuery } from "@apollo/client";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { User } from "@/types/models/user";
import { Check, ChevronsUpDown, Users, Lock, Globe, Settings, Trash2, Loader2, Folder, Building2 } from "@/components/icons";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { sameEntityId, toNumericId } from "@/lib/same-entity-id";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { Label } from "./ui/label";

const VISIBILITY_OPTIONS = [
  { value: 'private', label: 'Private', description: 'Only you can see this agent', icon: Lock },
  { value: 'users', label: 'Shared with Users', description: 'Share with specific users', icon: Users },
  { value: 'roles', label: 'Shared with Roles', description: 'Share with specific roles', icon: Settings },
  { value: 'teams', label: 'Shared with Teams', description: 'Share with specific teams', icon: Building2 },
  { value: 'public', label: 'Public', description: 'Anyone can see this agent', icon: Globe },
  /* { value: 'projects', label: 'Projects', description: 'Share with specific projects', icon: Folder } */
]

type Modes = 'private' | 'users' | 'roles' | 'teams' | 'public' /* | 'projects' */

/**
 * A user id as it may *arrive*: RBAC subject ids are `ID!` in the SDL and
 * deserialise to strings, while ids picked out of the user search come back
 * from `users.id` (`Float`) as numbers.
 */
type IncomingUserId = string | number

// Ids are normalised with toNumericId on the way into state, so this
// component's arrays — and what onChange hands back — hold one consistent type.
// Without it, ids from a query ("22") and ids from the user search (22) sat in
// the same array and every `===` between them was false: permission edits and
// removals were silently dropped on save.

export function RBACControl({
  allowedModes,
  initialRightsMode,
  modalMode = false,
  subjectLabel = 'agent',
  label,
  initialUsers,
  initialRoles,
  initialTeams,
  // initialProjects,
  onChange
}: {
  allowedModes?: Modes[],
  modalMode?: boolean,
  /**
   * What the visibility copy refers to ("agent", "transcript", …) — fixes the
   * context-blind "Only you can see this agent" on non-agent consumers
   * (design/pages/transcriptions.md §4). Defaults to the legacy "agent" so
   * existing call sites render byte-identical copy.
   */
  subjectLabel?: string,
  /**
   * Name of the control when the caller renders its own visible label above
   * it. The built-in "Visibility & sharing" heading is then left out, so the
   * same thing is not announced twice (the chat memory card showed "Who can
   * see this" directly above it), and this text names the picker for screen
   * readers instead.
   */
  label?: string,
  initialRightsMode: 'private' | 'users' | 'roles' | 'teams' | 'public' /* | 'projects' */ | undefined,
  // Accepts either shape (see IncomingUserId); normalised to numbers on the way
  // in, so onChange always emits the numeric ids the API expects.
  initialUsers: { id: IncomingUserId, rights: 'read' | 'write' }[] | undefined,
  initialRoles: { id: string, rights: 'read' | 'write' }[] | undefined,
  initialTeams?: { id: string, rights: 'read' | 'write' }[] | undefined,
  // initialProjects: { id: string, rights: 'read' | 'write' }[] | undefined,
  onChange: (rights_mode: Modes, users: { id: number, rights: 'read' | 'write' }[], roles: { id: string, rights: 'read' | 'write' }[], teams: { id: string, rights: 'read' | 'write' }[]/* , projects: { id: string, rights: 'read' | 'write' }[] */) => void
}) {
  const [visibility, setVisibility] = useState<Modes | undefined>(initialRightsMode)
  const [selectedUsers, setSelectedUsers] = useState<{ id: number, rights: 'read' | 'write' }[]>(
    () => (initialUsers || []).map(u => ({ ...u, id: toNumericId(u.id) }))
  )
  const [selectedRoles, setSelectedRoles] = useState<{ id: string, rights: 'read' | 'write' }[]>(initialRoles || [])
  const [selectedTeams, setSelectedTeams] = useState<{ id: string, rights: 'read' | 'write' }[]>(initialTeams || [])
  const [hydratedUsers, setHydratedUsers] = useState<User[]>([])
  const [visibilitySelectorOpen, setVisibilitySelectorOpen] = useState(false)
  const [userFilters, setUserFilters] = useState<any[]>([])
  const [userSearchValue, setUserSearchValue] = useState('')
  const [debouncedUserSearch, setDebouncedUserSearch] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [modalLoading, setModalLoading] = useState(false)
  const client = useApolloClient()

  // ADDITIVE (work item 2.8 / agents.md item 45): 300 ms debounce on the
  // user-search refetch so we don't fire a query per keystroke. No prop/API
  // change; only the internal trigger of `refetchUsers` is delayed.
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedUserSearch(userSearchValue), 300)
    return () => clearTimeout(timer)
  }, [userSearchValue])

  // GraphQL queries for RBAC
  const { data: usersData, loading: usersLoading, refetch: refetchUsers } = useQuery(GET_USERS, {
    variables: { page: 1, limit: 5, filters: userFilters },
    skip: visibility !== 'users' || !debouncedUserSearch
  })

  const roles = useQuery(GET_USER_ROLES, {
    fetchPolicy: "cache-first",
    nextFetchPolicy: "network-only",
    variables: {
      page: 1,
      limit: 30,
      filters: [
        {
          type: {
            ne: "api"
          }
        }
      ]
    },
  });

  const teams = useQuery(GET_TEAMS, {
    fetchPolicy: "cache-first",
    nextFetchPolicy: "network-only",
    variables: {
      page: 1,
      limit: 100,
    },
  });


  // User search function
  const searchUsers = useCallback((value: string) => {
    setUserSearchValue(value)
  }, [])

  // ADDITIVE: build filters + refetch on the DEBOUNCED value rather than per
  // keystroke. Preserves the prior filter shape (email.contains + type.ne).
  useEffect(() => {
    if (!debouncedUserSearch) return
    const copy: any[] = [{ type: { ne: "api" } }]
    copy.push({ email: { contains: debouncedUserSearch } })
    setUserFilters(copy)
    refetchUsers()
  }, [debouncedUserSearch, refetchUsers])

  const hydrateUsers = async (max: number  = 5) => {
    setModalLoading(true)
    if (!selectedUsers || selectedUsers.length === 0) {
      setHydratedUsers([])
      setModalLoading(false)
      return
    }

    const promises = selectedUsers?.slice(0, max).map(async ({ id, rights }) => {
      const user = await client.query({
        query: GET_USER_BY_ID,
        variables: {
          id
        }
      })
      return {
        ...user.data.userById,
        rights
      };
    })
    const results = await Promise.all(promises)
    setHydratedUsers(results)
    setModalLoading(false)
  }

  useEffect(() => {
    hydrateUsers(5)
  }, [])

  useEffect(() => {
    onChange(visibility as Modes, selectedUsers, selectedRoles, selectedTeams)
  }, [visibility, selectedUsers, selectedRoles, selectedTeams])

  const filteredUsers = hydratedUsers?.slice(0, 5).filter(user => !!user?.id)

  let visibilityOptions = VISIBILITY_OPTIONS.map(option => ({
    ...option,
    description: option.description.replace('agent', subjectLabel),
  }))
  if (allowedModes?.length) {
    visibilityOptions = visibilityOptions.filter(option => allowedModes.includes(option.value as Modes))
  }

  return (
    <>
      <div className="space-y-2">
        {label ? null : <Label className="text-sm font-medium">Visibility & sharing</Label>}
        <Popover modal={modalMode || false} open={visibilitySelectorOpen} onOpenChange={setVisibilitySelectorOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              role="combobox"
              aria-expanded={visibilitySelectorOpen}
              aria-label={label}
              className="w-full justify-between text-sm capitalize"
            >
              {visibilityOptions.find(option => option.value === visibility)?.label || "Select visibility..."}
              <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-full p-0">
            <Command>
              <CommandInput placeholder="Search options..." />
              <CommandList>
                <CommandEmpty>No options found.</CommandEmpty>
                <CommandGroup>
                  {visibilityOptions.map((option: any) => (
                    <CommandItem
                      key={option.value}
                      onSelect={() => {
                        if (option.value !== "users") {
                          setSelectedUsers([])
                        }
                        if (option.value !== "roles") {
                          setSelectedRoles([])
                        }
                        if (option.value !== "teams") {
                          setSelectedTeams([])
                        }
                        setVisibility(option.value)
                        setVisibilitySelectorOpen(false)
                      }}
                    >
                      <Check
                        className={cn(
                          "mr-2 h-4 w-4",
                          visibility === option.value ? "opacity-100" : "opacity-0"
                        )}
                      />
                      <div className="flex flex-col">
                        <span>{option.label}</span>
                        <span className="text-xs text-muted-foreground">{option.description}</span>
                      </div>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </div>

      {/* Users sharing section */}
      {visibility === 'users' && (
        <div className="space-y-3 pt-3">
          <div>
            <Label className="text-sm font-medium">Share with users</Label>
            {/* Search bar */}
            <div className="mt-2">
              <Input
                placeholder="Search users by email..."
                value={userSearchValue}
                onChange={(e) => searchUsers(e.target.value)}
                className="text-sm"
              />
            </div>

            {/* Search results */}
            {usersLoading && (
              <div className="mt-2 flex items-center justify-center py-4">
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                <span className="text-sm text-muted-foreground">Loading users...</span>
              </div>
            )}
            {!usersLoading && usersData && usersData.usersPagination?.items.length > 0 && (
              <div className="mt-2">
                <div className="text-xs text-muted-foreground mb-1">Search Results:</div>
                <div className="max-h-50 overflow-y-auto border rounded-lg">
                  {usersData.usersPagination.items.filter(user => !selectedUsers.some(selected => sameEntityId(selected.id, user.id))).map((user: any) => (
                    <label key={user.id} className="flex items-center space-x-2 p-2 hover:bg-muted/50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedUsers.some(selected => sameEntityId(selected.id, user.id))}
                        onChange={(e) => {
                          setSelectedUsers(prev => [...prev, { id: user.id, rights: 'read' }])
                          setHydratedUsers(prev => [...prev, {
                            ...user,
                            rights: 'read'
                          }])
                        }}
                      />
                      <span className="text-sm">{user.email}</span>
                    </label>
                  ))}
                </div>
                <div className="text-xs text-muted-foreground mt-2">
                  <span className="font-medium">Note:</span> Only the first 5 users are shown, use the Search bar to find more users.
                </div>
              </div>
            )}
            {!usersLoading && userSearchValue && usersData && usersData.usersPagination.items.length === 0 && (
              <div className="mt-2 text-center py-4">
                <span className="text-sm text-muted-foreground">No users found</span>
              </div>
            )}

            {/* Selected users list */}
            {filteredUsers?.length > 0 ? (
              <div className="mt-2">
                <div className="text-xs text-muted-foreground mb-1">Selected Users:</div>
                <div className="space-y-1">
                  {filteredUsers.map((user: any) => (
                    <div key={user.id} className="flex items-center gap-2 border p-2 rounded-lg text-sm">
                      <span className="flex-1 pl-2">{user.email}</span>
                      <Select
                        value={user.rights}
                        onValueChange={(value: 'read' | 'write') => {
                          setSelectedUsers(prev =>
                            prev.map(selected =>
                              sameEntityId(selected.id, user.id)
                                ? { ...selected, rights: value }
                                : selected
                            )
                          )
                          setHydratedUsers(prev =>
                            prev.map(hydratedUser =>
                              sameEntityId(hydratedUser.id, user.id)
                                ? { ...hydratedUser, rights: value }
                                : hydratedUser
                            )
                          )
                        }}
                      >
                        <SelectTrigger className="h-6 w-20 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="read">Read</SelectItem>
                          <SelectItem value="write">Write</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-5 w-5 p-0 hover:bg-blue-100"
                        onClick={() => {
                          setSelectedUsers(prev => prev.filter(selected => !sameEntityId(selected.id, user.id)))
                          setHydratedUsers(prev => prev.filter(hydratedUser => !sameEntityId(hydratedUser.id, user.id)))
                        }}
                      >
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                  ))}
                  {selectedUsers && selectedUsers.length > 5 && (
                    <Button
                      variant="link"
                      type="button"
                      className="h-auto p-0 text-blue-600 hover:text-blue-800 text-xs"
                      onClick={() => {
                        hydrateUsers(50)
                        setModalOpen(true)
                      }}
                    >
                      + {selectedUsers.length - 5} more users
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-2 text-center py-4">
                <span className="text-sm text-muted-foreground">No users selected.</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Roles sharing section */}
      {visibility === 'roles' && (
        <div className="space-y-3">
          <div>
            <Label className="text-sm font-medium">Share with roles ({selectedRoles?.length || 0})</Label>

            {/* Available roles list */}
            <div className="mt-2">
              <div className="text-xs text-muted-foreground mb-1">Available Roles</div>
              {roles.loading && (
                <div className="flex items-center justify-center py-4 border rounded-lg">
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  <span className="text-sm text-muted-foreground">Loading roles...</span>
                </div>
              )}
              {!roles.loading && roles.data && (
                <div className="max-h-24 overflow-y-auto border rounded-lg">
                  {roles.data.rolesPagination.items.map((role: any) => (
                    <label key={role.id} className="flex items-center space-x-2 p-2 hover:bg-muted/50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedRoles.some(selected => selected.id === role.id)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedRoles(prev => [...prev, { id: role.id, rights: 'read' }])
                          } else {
                            setSelectedRoles(prev => prev.filter(selected => selected.id !== role.id))
                          }
                        }}
                      />
                      <span className="text-sm capitalize">{role.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            {/* Selected roles list */}
            {selectedRoles.length > 0 && roles.data && (
              <div className="mt-2">
                <div className="text-xs text-muted-foreground mb-1">Selected Roles:</div>
                <div className="space-y-1">
                  {selectedRoles.map((selectedRole: any) => {
                    const role = roles.data.rolesPagination.items.find((r: any) => r.id === selectedRole.id)
                    return (
                      <div key={selectedRole.id} className="flex items-center gap-2 border p-2 rounded-lg text-sm">
                        <span className="flex-1 pl-2 capitalize">{role?.name}</span>
                        <Select
                          value={selectedRole.rights}
                          onValueChange={(value: 'read' | 'write') => {
                            setSelectedRoles(prev =>
                              prev.map(selected =>
                                selected.id === selectedRole.id
                                  ? { ...selected, rights: value }
                                  : selected
                              )
                            )
                          }}
                        >
                          <SelectTrigger className="h-6 text-xs w-20 border-none">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="read">
                              <span className="pr-7">Read</span>
                            </SelectItem>
                            <SelectItem value="write">
                              <span className="pr-7">Write</span>
                            </SelectItem>
                          </SelectContent>
                        </Select>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-5 w-5 p-0 hover:bg-blue-100"
                          onClick={() => {
                            setSelectedRoles(prev => prev.filter(selected => selected.id !== selectedRole.id))
                          }}
                        >
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Teams sharing section */}
      {visibility === 'teams' && (
        <div className="space-y-3">
          <div>
            <Label className="text-sm font-medium">Share with teams ({selectedTeams?.length || 0})</Label>

            {/* Available teams list */}
            <div className="mt-2">
              <div className="text-xs text-muted-foreground mb-1">Available Teams</div>
              {teams.loading && (
                <div className="flex items-center justify-center py-4 border rounded-lg">
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  <span className="text-sm text-muted-foreground">Loading teams...</span>
                </div>
              )}
              {!teams.loading && teams.data && (
                <div className="max-h-24 overflow-y-auto border rounded-lg">
                  {teams.data.teamsPagination.items.map((team: any) => (
                    <label key={team.id} className="flex items-center space-x-2 p-2 hover:bg-muted/50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedTeams.some(selected => selected.id === team.id)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedTeams(prev => [...prev, { id: team.id, rights: 'read' }])
                          } else {
                            setSelectedTeams(prev => prev.filter(selected => selected.id !== team.id))
                          }
                        }}
                      />
                      <span className="text-sm capitalize">{team.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            {/* Selected teams list */}
            {selectedTeams.length > 0 && teams.data && (
              <div className="mt-2">
                <div className="text-xs text-muted-foreground mb-1">Selected Teams:</div>
                <div className="space-y-1">
                  {selectedTeams.map((selectedTeam: any) => {
                    const team = teams.data.teamsPagination.items.find((t: any) => t.id === selectedTeam.id)
                    return (
                      <div key={selectedTeam.id} className="flex items-center gap-2 border p-2 rounded-lg text-sm">
                        <span className="flex-1 pl-2 capitalize">{team?.name}</span>
                        <Select
                          value={selectedTeam.rights}
                          onValueChange={(value: 'read' | 'write') => {
                            setSelectedTeams(prev =>
                              prev.map(selected =>
                                selected.id === selectedTeam.id
                                  ? { ...selected, rights: value }
                                  : selected
                              )
                            )
                          }}
                        >
                          <SelectTrigger className="h-6 text-xs w-20 border-none">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="read">
                              <span className="pr-7">Read</span>
                            </SelectItem>
                            <SelectItem value="write">
                              <span className="pr-7">Write</span>
                            </SelectItem>
                          </SelectContent>
                        </Select>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-5 w-5 p-0 hover:bg-blue-100"
                          onClick={() => {
                            setSelectedTeams(prev => prev.filter(selected => selected.id !== selectedTeam.id))
                          }}
                        >
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal for viewing all selected users */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen} >
        <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>All Selected Users ({selectedUsers?.length || 0})</DialogTitle>
            <DialogDescription>
              View and manage all selected users and their permissions
            </DialogDescription>
          </DialogHeader>

          <ScrollArea className="flex-1 pr-4">
            {modalLoading && (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin mr-2" />
                <span className="text-sm text-muted-foreground">Loading users...</span>
              </div>
            )}

            {!modalLoading && hydratedUsers.length > 0 && (
              <div className="space-y-2">
                {hydratedUsers.map((user: any) => (
                  <div key={user.id} className="flex items-center gap-3 border p-3 rounded-lg">
                    <span className="flex-1">{user.email}</span>
                    <Select
                      value={user.rights}
                      onValueChange={(value: 'read' | 'write') => {
                        // Update selectedUsers state
                        setSelectedUsers(prev =>
                          prev.map(selected =>
                            sameEntityId(selected.id, user.id)
                              ? { ...selected, rights: value }
                              : selected
                          )
                        )
                        // Update hydratedUsers state if this user is in the first 5
                        setHydratedUsers(prev =>
                          prev.map(hydratedUser =>
                            sameEntityId(hydratedUser.id, user.id)
                              ? { ...hydratedUser, rights: value }
                              : hydratedUser
                          )
                        )
                      }}
                    >
                      <SelectTrigger className="w-24">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="read">Read</SelectItem>
                        <SelectItem value="write">Write</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-8 p-0 hover:bg-destructive/10"
                      onClick={() => {
                        setSelectedUsers(prev => prev.filter(selected => !sameEntityId(selected.id, user.id)))
                        setHydratedUsers(prev => prev.filter(hydratedUser => !sameEntityId(hydratedUser.id, user.id)))
                      }}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}

            {!modalLoading && hydratedUsers.length === 0 && (
              <div className="text-center py-8">
                <span className="text-sm text-muted-foreground">No users selected</span>
              </div>
            )}
          </ScrollArea>
        </DialogContent>
      </Dialog >
    </>
  )
}