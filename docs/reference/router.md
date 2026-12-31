# Router — `@omerdlw/core/router`

> **Read this first if you need to:** connect the framework to your application's router.

The framework has no router of its own and depends on none. The application hands it the current path, a way to navigate and, if it has one, its link component. `RouterProvider` must sit **above** `CoreProvider`.

| Prop       | Type         | Meaning                                                                                   |
| :--------- | :----------- | :---------------------------------------------------------------------------------------- |
| `pathname` | `string`     | **Required.** The current path, without query or hash.                                    |
| `router`   | `AppRouter`  | **Required.** `push`, `replace`, `back`, `prefetch`. Keep the same object across renders. |
| `link`     | `RouterLink` | A component taking `href`. A plain `<a>` when left out.                                   |

Also exported for your own components: `usePathname()`, `useRouter()`, `Link`.

## React Router

```tsx
import { useMemo } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { RouterProvider, type RouterLinkProps } from "@omerdlw/core/router";

const AppLink = ({ href, ...props }: RouterLinkProps) => (
  <Link {...props} to={href} />
);

export function AppRouterProvider({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const router = useMemo(
    () => ({
      back: () => navigate(-1),
      prefetch: () => {},
      push: (href: string) => navigate(href),
      replace: (href: string) => navigate(href, { replace: true }),
    }),
    [navigate],
  );
  return (
    <RouterProvider pathname={pathname} router={router} link={AppLink}>
      {children}
    </RouterProvider>
  );
}
```

## Server signals

A router that signals redirects or missing pages by throwing needs those errors to leave a server action. Pass `rethrow` to the server kit and return `true` for them:

```ts
createServer({ rethrow: (error) => isRouterSignal(error) }); // your router's own check
```

## Implementation

`src/react/router/router.tsx`. The path lives in its own context, so a navigation does not re-render components that only navigate.
