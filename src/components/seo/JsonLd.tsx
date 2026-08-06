import { useJsonLd } from "@/lib/head";

/** Renders a JSON-LD script block into <head>. */
export function JsonLd({ id = "page", data }: { id?: string; data: Record<string, unknown> }) {
  useJsonLd(id, data);
  return null;
}

export function collectionPage(name: string, description: string, url: string) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name,
    description,
    url: `https://fleetfrsystem.lovable.app${url}`,
  };
}

export interface ShopLike {
  name: string;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  phone?: string | null;
}

export function shopsLocalBusiness(shops: ShopLike[]) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Repair shops directory",
    itemListElement: shops.slice(0, 50).map((s, i) => ({
      "@type": "ListItem",
      position: i + 1,
      item: {
        "@type": "LocalBusiness",
        name: s.name,
        ...(s.phone ? { telephone: s.phone } : {}),
        ...(s.address || s.city || s.state || s.zip
          ? {
              address: {
                "@type": "PostalAddress",
                ...(s.address ? { streetAddress: s.address } : {}),
                ...(s.city ? { addressLocality: s.city } : {}),
                ...(s.state ? { addressRegion: s.state } : {}),
                ...(s.zip ? { postalCode: s.zip } : {}),
                addressCountry: "US",
              },
            }
          : {}),
      },
    })),
  };
}
