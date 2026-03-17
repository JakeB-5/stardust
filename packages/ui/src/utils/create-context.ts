// Typed context factory for @stardust/ui
import { createContext as reactCreateContext, useContext } from 'react';

export interface CreateContextOptions<T> {
  /** Error message when hook is used outside of provider */
  errorMessage?: string;
  /** Default value – if provided, provider is optional */
  defaultValue?: T;
}

export type ContextTuple<T> = [
  React.Context<T | undefined>,
  () => T,
];

/**
 * Creates a typed React context with a corresponding hook.
 * The hook throws a descriptive error if used outside the provider
 * (unless a defaultValue is supplied).
 *
 * Usage:
 *   const [MyContext, useMyContext] = createContext<MyType>('MyComponent');
 */
export function createContext<T>(
  name: string,
  options: CreateContextOptions<T> = {}
): ContextTuple<T> {
  const {
    errorMessage = `use${name} must be used within a ${name}Provider`,
    defaultValue,
  } = options;

  const Context = reactCreateContext<T | undefined>(defaultValue);
  Context.displayName = name;

  function useCtx(): T {
    const value = useContext(Context);
    if (value === undefined) {
      throw new Error(errorMessage);
    }
    return value;
  }

  return [Context, useCtx];
}
