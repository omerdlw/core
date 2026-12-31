import {
  type AnchorHTMLAttributes,
  type ComponentType,
  createContext,
  type JSX,
  type ReactNode,
  type Ref,
  useContext,
  useMemo,
} from "react";

export interface AppRouter {
  back(): void;
  prefetch(
    href: string,
    options?: { kind?: string; onInvalidate?: () => void },
  ): void;
  push(href: string, options?: { scroll?: boolean }): void;
  replace(href: string, options?: { scroll?: boolean }): void;
}

export interface RouterLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string;
  ref?: Ref<HTMLAnchorElement>;
}

export type RouterLink = ComponentType<RouterLinkProps>;

export interface RouterProviderProps {
  /** The current path, without query or hash. */
  pathname: string;
  /** Keep the same object between renders. */
  router: AppRouter;
  /** The application's link component; a plain anchor when left out. */
  link?: RouterLink;
  children?: ReactNode;
}

function PlainLink({ href, ...props }: RouterLinkProps): JSX.Element {
  return <a {...props} href={href} />;
}

const PathnameContext = createContext<string | null>(null);
const RouterContext = createContext<{
  router: AppRouter;
  link: RouterLink;
} | null>(null);

export function RouterProvider({
  pathname,
  router,
  link = PlainLink,
  children,
}: RouterProviderProps): JSX.Element {
  const value = useMemo(() => ({ router, link }), [router, link]);
  return (
    <RouterContext value={value}>
      <PathnameContext value={pathname}>{children}</PathnameContext>
    </RouterContext>
  );
}

const MISSING =
  "Core has no router: render a <RouterProvider> above <CoreProvider>.";

function useRouterContext() {
  const context = useContext(RouterContext);
  if (!context) throw new Error(MISSING);
  return context;
}

export function usePathname(): string {
  const pathname = useContext(PathnameContext);
  if (pathname === null) throw new Error(MISSING);
  return pathname;
}

export function useRouter(): AppRouter {
  return useRouterContext().router;
}

export function Link(props: RouterLinkProps): JSX.Element {
  const { link: Component } = useRouterContext();
  return <Component {...props} />;
}
