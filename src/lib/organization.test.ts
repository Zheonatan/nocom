import assert from "node:assert/strict";
import test from "node:test";
import { move, organize, ranked } from "./organization.ts";
import type { Todo } from "./todos.ts";

function item(id: string, created_at: number, done = false): Todo {
  return {
    id, created_at, done, title: id, tab_id: "aba", repeat: "none",
    reminder: "none", remind_at: null, done_at: null,
  };
}

test("ordem manual mantém os grupos e não altera os registros", () => {
  const list = [item("a", 1), item("b", 2), item("c", 3), item("d", 4, true), item("e", 5)];
  const result = organize(list, "2026-12-15", true, new Set(["c", "d"]), ["d", "b", "a", "c"]);
  assert.deepEqual(result.map((row) => row.id), ["c", "b", "a", "e", "d"]);
  assert.deepEqual(list.map((row) => row.created_at), [1, 2, 3, 4, 5]);
});

test("ordem automática por data volta sem apagar as fixações", () => {
  const list = [item("a", 1), item("b", 2), item("dia 17/12", 3)];
  const result = organize(list, "2026-12-15", true, new Set(["b"]));
  assert.deepEqual(result.map((row) => row.id), ["b", "dia 17/12", "a"]);
});

test("a ordem das abas tolera IDs antigos, ausentes e recém-criados", () => {
  const ids = ["a", "b", "c"];
  assert.deepEqual(move(ids, "c", "a"), ["c", "a", "b"]);
  assert.deepEqual(move(ids, "x", "a"), ids);
  assert.deepEqual(ranked(ids.map((id) => ({ id })), ["x", "b"]).map((tab) => tab.id),
    ["b", "a", "c"]);
});
