/**
 * Store marks for "Hacer compras".
 *
 * Real brands use their real marks (Simple Icons, Wikimedia Commons). The
 * neighbourhood stores are fictional, so their logos are designed locally.
 * An admin-set `logoUrl` always wins.
 */
const LOCAL_LOGOS: Record<string, string> = {
  // Real brands
  "McDonald's": "/merchants/mcdonalds.svg",
  "Coca-Cola Store": "/merchants/cocacola.svg",
  "Mercado Libre": "/merchants/mercadolibre.svg",
  "Banco Galicia": "/merchants/galicia.svg",
  "Estación YPF": "/merchants/ypf.svg",
  "Apple Store": "/merchants/apple.svg",
  Amazon: "/merchants/amazon.svg",
  Netflix: "/merchants/netflix.svg",
  "Disney+": "/merchants/disneyplus.svg",
  Starbucks: "/merchants/starbucks.svg",
  Nike: "/merchants/nike.svg",
  Walmart: "/merchants/walmart.svg",
  // Invented neighbourhood stores
  "Kiosco La Esquina": "/merchants/kiosco-la-esquina.svg",
  "Panadería San José": "/merchants/panaderia-san-jose.svg",
  "Verdulería Don Pedro": "/merchants/verduleria-don-pedro.svg",
  "Carnicería El Novillo": "/merchants/carniceria-el-novillo.svg",
  "Farmacia del Centro": "/merchants/farmacia-del-centro.svg",
  "Librería Rayuela": "/merchants/libreria-rayuela.svg",
  "Ferretería El Tornillo": "/merchants/ferreteria-el-tornillo.svg",
  "Peluquería Estilo": "/merchants/peluqueria-estilo.svg",
  "Parrilla Los Amigos": "/merchants/parrilla-los-amigos.svg",
  "Heladería Italia": "/merchants/heladeria-italia.svg",
  "Lavadero Burbujas": "/merchants/lavadero-burbujas.svg",
  "Gimnasio Fuerza": "/merchants/gimnasio-fuerza.svg",
};

export function merchantLogo(name: string, logoUrl: string | null): string | null {
  return logoUrl || LOCAL_LOGOS[name] || null;
}
