// A few functions are used by a file that loads before the file defining them.
// They are looked up here at call time, which keeps the build order unchanged
// and avoids circular imports.
export const late = {};

export function provide(name, get) {
  Object.defineProperty(late, name, { get, enumerable: true });
}
