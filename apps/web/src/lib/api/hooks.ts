"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authed, useSession } from "../session";
import type { Category, Collection, Item, ItemKind, Locale, NewCategory, NewItem, NewUser, Role, StationAssignment, Unit, User } from "./types";

// React Query hooks over the Phase 0 endpoints (Catalog and Identity). Reads run only while signed in; every write
// carries the Idempotency-Key its form chose (useIdempotencyKey) and refreshes the lists it changes.

function useSignedIn(): boolean {
  return useSession((s) => s.status === "signed-in");
}

export function useUnits() {
  const enabled = useSignedIn();
  return useQuery({
    queryKey: ["units"],
    queryFn: async () => (await authed<Collection<Unit>>("/units")).data,
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useCategories() {
  const enabled = useSignedIn();
  return useQuery({
    queryKey: ["categories"],
    queryFn: async () => (await authed<Collection<Category>>("/categories")).data,
    enabled,
  });
}

export function useItems(kind: ItemKind | null) {
  const enabled = useSignedIn();
  return useQuery({
    queryKey: ["items", kind ?? "all"],
    queryFn: async () => (await authed<Collection<Item>>("/items", { query: { kind: kind ?? undefined } })).data,
    enabled,
  });
}

export function useUsers() {
  const enabled = useSignedIn();
  return useQuery({
    queryKey: ["users"],
    queryFn: async () => (await authed<Collection<User>>("/users")).data,
    enabled,
  });
}

interface Write<T> {
  body: T;
  idempotencyKey: string;
}

export function useCreateItem() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ body, idempotencyKey }: Write<NewItem>) => authed<Item>("/items", { method: "POST", body, idempotencyKey }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["items"] }),
  });
}

export function useCreateCategory() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ body, idempotencyKey }: Write<NewCategory>) =>
      authed<Category>("/categories", { method: "POST", body, idempotencyKey }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["categories"] }),
  });
}

export function useCreateUser() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ body, idempotencyKey }: Write<NewUser>) => authed<User>("/users", { method: "POST", body, idempotencyKey }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["users"] }),
  });
}

/** PATCH /users/{id} with the On call switch only (the go-live settings, 2026-11-02; people.manage, the admin). */
export function usePatchUserOnCall() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body, idempotencyKey }: Write<{ on_call: boolean }> & { id: number }) =>
      authed<User>(`/users/${id}`, { method: "PATCH", body, idempotencyKey }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["users"] }),
  });
}

/** What the admin may change about a person after adding them (PATCH /users/{id}, people.manage): any of these. */
export interface PersonChanges {
  name?: string;
  role?: Role;
  locale?: Locale;
  is_active?: boolean;
  password?: string;
}

/** PATCH /users/{id} from the person's Manage drawer: their details, whether they can sign in, a new password. */
export function useUpdateUser() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body, idempotencyKey }: Write<PersonChanges> & { id: number }) => authed<User>(`/users/${id}`, { method: "PATCH", body, idempotencyKey }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["users"] }),
  });
}

/** PUT /users/{id}/stations (people.manage): the person's work stations, replaced as a whole (an empty list: none). */
export function useReplaceUserStations() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body, idempotencyKey }: Write<{ assignments: StationAssignment[] }> & { id: number }) =>
      authed<{ user_id: number; assignments: StationAssignment[] }>(`/users/${id}/stations`, { method: "PUT", body, idempotencyKey }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["users"] }),
  });
}

/**
 * POST /users/{id}/short-code/reset (people.manage): a new 4-digit code for the shared pad. The answer carries the code once, in clear; the
 * server keeps only its hash, so the screen shows it until it is closed and never again.
 */
export function useResetShortCode() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, idempotencyKey }: { id: number; idempotencyKey: string }) =>
      authed<{ user_id: number; short_code: string }>(`/users/${id}/short-code/reset`, { method: "POST", body: {}, idempotencyKey }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["users"] }),
  });
}
