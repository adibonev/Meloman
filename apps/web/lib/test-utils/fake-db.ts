// A tiny stand-in for `@meloman/db` in unit tests of server code. Every
// awaited query chain takes the next queued result (selects, updates and
// deletes have their own queues; an empty queue gives []), and each
// `update().set(values)` / `insert().values(values)` is recorded.
//
//   jest.mock("@meloman/db", () =>
//     jest.requireActual("@/lib/test-utils/fake-db").fakeDbModule
//   );

type Row = Record<string, unknown>;

export const selectResults: Row[][] = [];
export const updateResults: Row[][] = [];
export const updates: Row[] = [];
export const deleteResults: Row[][] = [];
// How many deletes ran (an object, so importers see the live value).
export const deletes = { count: 0 };

export function resetFakeDb() {
  selectResults.length = 0;
  updateResults.length = 0;
  updates.length = 0;
  deleteResults.length = 0;
  deletes.count = 0;
}

// Any method returns the chain itself; awaiting it resolves to `result()`.
function chain(result: () => unknown, onSet?: (values: Row) => void) {
  const proxy: Record<string, unknown> = new Proxy(
    {},
    {
      get(_, prop) {
        if (prop === "then") {
          return (
            resolve: (value: unknown) => void,
            reject: (error: unknown) => void
          ) => Promise.resolve(result()).then(resolve, reject);
        }
        if (prop === "set" && onSet) {
          return (values: Row) => {
            onSet(values);
            return proxy;
          };
        }
        return () => proxy;
      },
    }
  );
  return proxy;
}

export const fakeDbModule = {
  db: {
    select: () => chain(() => selectResults.shift() ?? []),
    update: () =>
      chain(
        () => updateResults.shift() ?? [],
        (values) => updates.push(values)
      ),
    delete: () =>
      chain(() => {
        deletes.count += 1;
        return deleteResults.shift() ?? [];
      }),
  },
};
