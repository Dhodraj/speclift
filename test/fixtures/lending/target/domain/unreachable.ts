/** The one place the target may throw: a value no case of a sum handles, which the compiler rules out. */
export const unreachable = (value: never): never => {
  throw new Error(`unreachable: ${String(value)}`);
};
