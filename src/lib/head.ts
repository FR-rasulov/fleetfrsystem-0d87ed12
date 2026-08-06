import { useEffect } from "react";

function upsert(selector: string, create: () => HTMLElement, apply: (el: HTMLElement) => void) {
  let el = document.head.querySelector<HTMLElement>(selector);
  if (!el) {
    el = create();
    document.head.appendChild(el);
  }
  apply(el);
}

/** Imperatively sync head tags for the current route. */
export function useHeadTags(tags: {
  title: string;
  description: string;
  canonical: string;
  noindex?: boolean;
}) {
  const { title, description, canonical, noindex } = tags;

  useEffect(() => {
    document.title = title;

    const meta = (attr: "name" | "property", key: string, content: string) =>
      upsert(
        `meta[${attr}="${key}"]`,
        () => {
          const m = document.createElement("meta");
          m.setAttribute(attr, key);
          return m;
        },
        (el) => el.setAttribute("content", content),
      );

    meta("name", "description", description);
    meta("property", "og:title", title);
    meta("property", "og:description", description);
    meta("property", "og:url", canonical);
    meta("name", "twitter:title", title);
    meta("name", "twitter:description", description);

    upsert(
      'link[rel="canonical"]',
      () => {
        const l = document.createElement("link");
        l.setAttribute("rel", "canonical");
        return l;
      },
      (el) => el.setAttribute("href", canonical),
    );

    const robots = document.head.querySelector('meta[name="robots"]');
    if (noindex) {
      meta("name", "robots", "noindex, nofollow");
    } else if (robots) {
      robots.remove();
    }
  }, [title, description, canonical, noindex]);
}

/** Injects a JSON-LD block into <head> for the lifetime of the component. */
export function useJsonLd(id: string, data: Record<string, unknown> | null) {
  useEffect(() => {
    if (!data) return;
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.dataset.jsonldId = id;
    script.textContent = JSON.stringify(data);
    document.head.appendChild(script);
    return () => {
      script.remove();
    };
  }, [id, JSON.stringify(data)]);
}
