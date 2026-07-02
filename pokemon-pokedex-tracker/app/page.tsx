"use client";

import { useEffect, useState } from "react";
import { pokemonList } from "@/src/data/pokemon";
import { supabase } from "@/lib/supabase";

type Tab = "pokedex" | "wishlist";

type CollectionItem = {
  id: string;
  dex_number: number;
  pokemon_name: string;
  claimed: boolean;
  selected_card_id?: string | null;
  selected_card_name?: string | null;
  selected_card_image?: string | null;
};

type Region = {
  name: string;
  start: number;
  end: number;
};

type Pokemon = {
  dexNumber: number;
  name: string;
};

type PokemonCard = {
  id: string;
  name: string;
  images: {
    small: string;
    large: string;
  };
  set: {
    name: string;
  };
  tcgplayer?: {
    prices?: Record<string, { market?: number }>;
  };
};

type WishlistItem = {
  id: string;
  card_id: string;
  card_name: string;
  pokemon_name: string;
  set_name: string | null;
  image_url: string | null;
  market_price: number | null;
  acquired: boolean;
};

type CardCacheRow = {
  id: string;
  pokemon_name: string;
  card_id: string;
  card_name: string;
  set_name: string | null;
  small_image: string | null;
  large_image: string | null;
  market_price: number | null;
  raw?: PokemonCard | null;
  created_at: string;
};

const CACHE_TTL_DAYS = 14;

const getCacheCutoffDate = () => {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - CACHE_TTL_DAYS);
  return cutoff.toISOString();
};

const getMarketPrice = (card: PokemonCard) => {
  const prices = card.tcgplayer?.prices;

  if (!prices) return null;

  const firstPrice = Object.values(prices).find(
    (price) => typeof price.market === "number"
  );

  return firstPrice?.market ?? null;
};

const cacheRowToPokemonCard = (row: CardCacheRow): PokemonCard => ({
  id: row.card_id,
  name: row.card_name,
  images: {
    small: row.small_image ?? "",
    large: row.large_image ?? "",
  },
  set: {
    name: row.set_name ?? "Unknown Set",
  },
});

const sanitizeApiCards = (cards: PokemonCard[]) =>
  cards.filter(
    (card) => card.id && card.name && card.images?.small && card.images?.large
  );

const saveCardsToCache = async (pokemonName: string, cards: PokemonCard[]) => {
  const rowsToInsert = cards.map((card) => ({
    pokemon_name: pokemonName,
    card_id: card.id,
    card_name: card.name,
    set_name: card.set?.name ?? "Unknown Set",
    small_image: card.images?.small ?? "",
    large_image: card.images?.large ?? "",
    market_price: getMarketPrice(card),
    raw: card,
  }));

  if (rowsToInsert.length === 0) return;

  const { error } = await supabase.from("card_cache").upsert(rowsToInsert, {
    onConflict: "card_id",
  });

  if (error) {
    console.error("Error saving card cache:", error);
  }
};

const fetchCardsFromPokemonApi = async (pokemonName: string) => {
  const response = await fetch(
    `https://api.pokemontcg.io/v2/cards?q=name:${pokemonName}`
  );
  const result = await response.json();

  return sanitizeApiCards(result.data ?? []);
};

const getCardsForPokemon = async (pokemonName: string) => {
  const cacheCutoff = getCacheCutoffDate();

  const { data: cachedCards, error: cacheError } = await supabase
    .from("card_cache")
    .select("*")
    .eq("pokemon_name", pokemonName)
    .gte("created_at", cacheCutoff);

  if (cacheError) {
    console.error("Error loading cached cards:", cacheError);
  }

  if (cachedCards && cachedCards.length > 0) {
    return (cachedCards as CardCacheRow[]).map(cacheRowToPokemonCard);
  }

  const apiCards = await fetchCardsFromPokemonApi(pokemonName);
  await saveCardsToCache(pokemonName, apiCards);

  return apiCards;
};

const searchCardsWithCache = async (searchTerm: string) => {
  const search = searchTerm.trim();

  if (!search) return [];

  const cacheCutoff = getCacheCutoffDate();
  const matchedPokemon = pokemonList.find(
    (pokemon) => pokemon.name.toLowerCase() === search.toLowerCase()
  );

  if (matchedPokemon) {
    return getCardsForPokemon(matchedPokemon.name);
  }

  const { data: cachedCards, error: cacheError } = await supabase
    .from("card_cache")
    .select("*")
    .ilike("card_name", `%${search}%`)
    .gte("created_at", cacheCutoff)
    .limit(50);

  if (cacheError) {
    console.error("Error searching cached cards:", cacheError);
  }

  if (cachedCards && cachedCards.length > 0) {
    return (cachedCards as CardCacheRow[]).map(cacheRowToPokemonCard);
  }

  const apiCards = await fetchCardsFromPokemonApi(search);
  await saveCardsToCache(search, apiCards);

  return apiCards;
};

const regions: Region[] = [
  { name: "Kanto", start: 1, end: 151 },
  { name: "Johto", start: 152, end: 251 },
  { name: "Hoenn", start: 252, end: 386 },
  { name: "Sinnoh", start: 387, end: 493 },
  { name: "Unova", start: 494, end: 649 },
  { name: "Kalos", start: 650, end: 721 },
  { name: "Alola", start: 722, end: 809 },
  { name: "Galar", start: 810, end: 905 },
  { name: "Paldea", start: 906, end: 1025 },
];

const OWNED_GREEN = "bg-green-800";
const OWNED_CARD_GREEN = "bg-green-800 border-green-700";

export default function Home() {
  const [activeTab, setActiveTab] = useState<Tab>("pokedex");
  const [collection, setCollection] = useState<CollectionItem[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showToTop, setShowToTop] = useState(false);

  const loadCollection = async () => {
    const { data, error } = await supabase.from("collection").select("*");

    if (error) {
      console.error("Error loading collection:", error);
      return;
    }

    setCollection(data ?? []);
  };

  useEffect(() => {
    loadCollection();
  }, []);

  useEffect(() => {
    const handleScroll = () => {
      setShowToTop(window.scrollY > 500);
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const setClaimed = async (
    dexNumber: number,
    pokemonName: string,
    claimed: boolean
  ) => {
    const { error } = await supabase.from("collection").upsert(
      {
        dex_number: dexNumber,
        pokemon_name: pokemonName,
        claimed,
        selected_card_id: claimed ? undefined : null,
        selected_card_name: claimed ? undefined : null,
        selected_card_image: claimed ? undefined : null,
      },
      {
        onConflict: "dex_number",
      }
    );

    if (error) {
      console.error("Error updating claimed state:", error);
      return;
    }

    await loadCollection();
  };

  return (
    <main className="min-h-screen bg-neutral-950 pb-24 text-white">
      <header className="sticky top-0 z-20 border-b border-neutral-900 bg-neutral-950/90 px-4 py-4 backdrop-blur">
        <div className="relative flex items-center gap-3 pl-14">
          <button
            onClick={() => setMenuOpen((current) => !current)}
            className={`group fixed left-4 top-4 z-50 flex h-11 w-11 items-center justify-center rounded-full transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] hover:scale-110 active:scale-95 ${
              menuOpen
                ? "translate-x-[15.00rem] rotate-180"
                : "translate-x-0 rotate-0"
            }`}
            aria-label="Open menu"
          >
            <span className="pokeball-icon">
              <span className="pokeball-top" />
              <span className="pokeball-line" />
              <span className="pokeball-center" />
              <span className="pokeball-bottom" />
            </span>
          </button>

          <div>
            <h1 className="text-2xl font-bold">Pokédex Tracker</h1>
            <p className="text-sm text-neutral-400">
              Track your Pokémon card collection
            </p>
          </div>

          {menuOpen && (
            <>
              <button
                onClick={() => setMenuOpen(false)}
                className="fixed inset-0 z-30 cursor-default bg-black/40 backdrop-blur-[1px]"
                aria-label="Close menu backdrop"
              />

              <aside className="fixed left-0 top-0 z-40 flex h-screen w-80 origin-left flex-col border-r border-neutral-800 bg-neutral-950 p-5 shadow-2xl animate-slide-in">
                <div className="mb-8 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-black uppercase tracking-[0.25em] text-neutral-500">
                      Menu
                    </p>
                    <h2 className="text-2xl font-black text-white">Project1025</h2>
                  </div>

                  <div className="h-12 w-12" />
                </div>

                <div className="space-y-5">
                  <button
                    onClick={() => {
                      setActiveTab("pokedex");
                      setMenuOpen(false);
                    }}
                    className="w-full text-left transition-all duration-200 hover:translate-x-1 active:scale-[0.99]"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`text-sm font-black uppercase tracking-[0.2em] ${
                          activeTab === "pokedex" ? "text-red-400" : "text-white"
                        }`}
                      >
                        Pokédex
                      </span>

                      <div
                        className={`h-px flex-1 ${
                          activeTab === "pokedex" ? "bg-red-500" : "bg-neutral-700"
                        }`}
                      />

                      <span className="text-lg font-bold text-neutral-400">›</span>
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      setActiveTab("wishlist");
                      setMenuOpen(false);
                    }}
                    className="w-full text-left transition-all duration-200 hover:translate-x-1 active:scale-[0.99]"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`text-sm font-black uppercase tracking-[0.2em] ${
                          activeTab === "wishlist" ? "text-red-400" : "text-white"
                        }`}
                      >
                        Wishlist
                      </span>

                      <div
                        className={`h-px flex-1 ${
                          activeTab === "wishlist" ? "bg-red-500" : "bg-neutral-700"
                        }`}
                      />

                      <span className="text-lg font-bold text-neutral-400">›</span>
                    </div>
                  </button>
                </div>

                <p className="mt-auto text-xs font-black uppercase tracking-[0.25em] text-neutral-600">
                  By Yashnugget
                </p>
              </aside>
            </>
          )}
        </div>
      </header>

      <section className="px-6 py-6 sm:px-8 lg:px-10">
        {activeTab === "pokedex" && (
          <PokedexTab
            collection={collection}
            loadCollection={loadCollection}
            setClaimed={setClaimed}
          />
        )}

        {activeTab === "wishlist" && (
          <WishlistTab loadCollection={loadCollection} />
        )}
      </section>

      {showToTop && (
        <button
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="fixed bottom-6 right-6 z-50 flex h-12 w-12 items-center justify-center rounded-full border border-neutral-700 bg-neutral-900 text-xl font-black text-white shadow-xl transition-all duration-300 hover:scale-110 hover:bg-neutral-800"
        >
          ↑
        </button>
      )}

      <style jsx global>{`
        @keyframes cardPop {
          0% {
            opacity: 0;
            transform: translateY(10px) scale(0.96);
          }
          100% {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }

        @keyframes modalPop {
          0% {
            opacity: 0;
            transform: translateY(18px) scale(0.96);
          }
          100% {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }

        @keyframes slideIn {
          0% {
            opacity: 0;
            transform: translateX(-100%) scaleX(0.96);
          }
          100% {
            opacity: 1;
            transform: translateX(0) scaleX(1);
          }
        }

        .card-pop {
          animation: cardPop 420ms cubic-bezier(0.16, 1, 0.3, 1) both;
        }

        .animate-in {
          animation: modalPop 180ms ease-out both;
        }

        .animate-slide-in {
          animation: slideIn 320ms cubic-bezier(0.16, 1, 0.3, 1) both;
        }

        .pokeball-icon {
          position: relative;
          display: block;
          height: 42px;
          width: 42px;
          overflow: hidden;
          border-radius: 9999px;
          border: 2px solid rgb(23 23 23);
          background: white;
          box-shadow: 0 0 0 1px rgb(64 64 64), 0 10px 24px rgb(0 0 0 / 0.35);
          transform: rotate(0deg);
          transition: transform 420ms cubic-bezier(0.16, 1, 0.3, 1),
            box-shadow 220ms ease, scale 220ms ease;
        }

        .group:hover .pokeball-icon {
          box-shadow: 0 0 0 1px rgb(239 68 68), 0 12px 28px rgb(239 68 68 / 0.2);
        }

        .pokeball-open {
          transform: rotate(180deg);
        }

        .pokeball-top {
          position: absolute;
          left: 0;
          top: 0;
          height: 50%;
          width: 100%;
          background: rgb(220 38 38);
        }

        .pokeball-bottom {
          position: absolute;
          bottom: 0;
          left: 0;
          height: 50%;
          width: 100%;
          background: white;
        }

        .pokeball-line {
          position: absolute;
          left: 0;
          top: 50%;
          z-index: 2;
          height: 4px;
          width: 100%;
          transform: translateY(-50%);
          background: rgb(23 23 23);
        }

        .pokeball-center {
          position: absolute;
          left: 50%;
          top: 50%;
          z-index: 3;
          height: 15px;
          width: 15px;
          transform: translate(-50%, -50%);
          border-radius: 9999px;
          border: 3px solid rgb(23 23 23);
          background: white;
          box-shadow: inset 0 0 0 2px rgb(229 229 229);
        }
      `}</style>
    </main>
  );
}

function PokedexTab({
  collection,
  loadCollection,
  setClaimed,
}: {
  collection: CollectionItem[];
  loadCollection: () => Promise<void>;
  setClaimed: (
    dexNumber: number,
    pokemonName: string,
    claimed: boolean
  ) => Promise<void>;
}) {
  const [searchTerm, setSearchTerm] = useState("");
  const [collapsedRegions, setCollapsedRegions] = useState<string[]>(
    regions.map((region) => region.name)
  );
  const [selectedPokemon, setSelectedPokemon] = useState<Pokemon | null>(null);
  const [previewCard, setPreviewCard] = useState<CollectionItem | null>(null);

  // Dashboard and region progress helpers
  const totalCollected = collection.filter(
    (item) => item.claimed || item.selected_card_image
  ).length;

  const getRegionCollected = (start: number, end: number) =>
    collection.filter(
      (item) =>
        item.dex_number >= start &&
        item.dex_number <= end &&
        (item.claimed || item.selected_card_image)
    ).length;

  const getProgressColor = (percent: number) => {
    if (percent >= 100) return "bg-green-500";
    if (percent >= 75) return "bg-lime-500";
    if (percent >= 50) return "bg-yellow-500";
    if (percent >= 25) return "bg-orange-500";
    return "bg-red-500";
  };

  const toggleRegion = (regionName: string) => {
    setCollapsedRegions((current) =>
      current.includes(regionName)
        ? current.filter((name) => name !== regionName)
        : [...current, regionName]
    );
  };

  const getCollectionItem = (dexNumber: number) =>
    collection.find((item) => item.dex_number === dexNumber);

  const filteredPokemon = pokemonList.filter((pokemon) => {
    const search = searchTerm.trim().toLowerCase();

    if (!search) return true;

    const paddedDexNumber = pokemon.dexNumber.toString().padStart(3, "0");

    return (
      pokemon.name.toLowerCase().includes(search) ||
      paddedDexNumber.includes(search) ||
      pokemon.dexNumber.toString().includes(search)
    );
  });

  return (
    <div>
      <h2 className="mb-2 text-xl font-bold">Pokédex</h2>
      <p className="mb-4 text-sm text-neutral-400">
        Gray = missing, green = owned, image = chosen card.
      </p>

      <input
        value={searchTerm}
        onChange={(event) => setSearchTerm(event.target.value)}
        placeholder="Search by name or Pokédex number..."
        className="mb-6 w-full rounded-xl border border-neutral-800 bg-neutral-900 px-4 py-3 text-white outline-none transition-all duration-200 placeholder:text-neutral-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20"
      />

      {/* Dashboard swimlane */}
      <section className="mb-7">
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-black uppercase tracking-[0.2em] text-white">
            Dashboard
          </h3>

          <div className="relative h-[2px] flex-1 overflow-hidden rounded-full bg-neutral-800">
            <div
              className={`h-full transition-all duration-700 ${getProgressColor(
                (totalCollected / 1025) * 100
              )}`}
              style={{
                width: `${(totalCollected / 1025) * 100}%`,
              }}
            />
          </div>

          <span
            className={`text-sm font-black ${
              totalCollected / 1025 >= 0.75
                ? "text-green-400"
                : totalCollected / 1025 >= 0.5
                ? "text-yellow-400"
                : totalCollected / 1025 >= 0.25
                ? "text-orange-400"
                : "text-red-400"
            }`}
          >
            {totalCollected}/1025
          </span>
        </div>
      </section>

      <div className="space-y-7">
        {regions.map((region) => {
          const regionPokemon = filteredPokemon.filter(
            (pokemon) =>
              pokemon.dexNumber >= region.start &&
              pokemon.dexNumber <= region.end
          );

          if (regionPokemon.length === 0) return null;

          // Region progress
          const regionCollected = getRegionCollected(region.start, region.end);
          const regionTotal = region.end - region.start + 1;
          const regionPercent = (regionCollected / regionTotal) * 100;

          const isCollapsed = collapsedRegions.includes(region.name);

          return (
            <section key={region.name}>
              <button
                onClick={() => toggleRegion(region.name)}
                className="mb-3 w-full text-left transition-all duration-200 hover:translate-x-1 active:scale-[0.99]"
              >
                <div className="flex items-center gap-3">
                  <h3 className="text-sm font-black uppercase tracking-[0.2em] text-white">
                    {region.name}
                  </h3>

                  <div className="relative h-[2px] flex-1 overflow-hidden rounded-full bg-neutral-800">
                    <div
                      className={`h-full transition-all duration-700 ${getProgressColor(regionPercent)}`}
                      style={{ width: `${regionPercent}%` }}
                    />
                  </div>

                  <span
                    className={`text-sm font-black ${
                      regionPercent >= 75
                        ? "text-green-400"
                        : regionPercent >= 50
                        ? "text-yellow-400"
                        : regionPercent >= 25
                        ? "text-orange-400"
                        : "text-red-400"
                    }`}
                  >
                    {regionCollected}/{regionTotal}
                  </span>

                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-full border border-neutral-700 bg-neutral-900 text-lg font-bold text-neutral-300 transition-all duration-300 hover:scale-110 hover:border-neutral-500 hover:bg-neutral-800 ${
                      isCollapsed ? "rotate-[-90deg]" : "rotate-0"
                    }`}
                  >
                    ⌄
                  </span>
                </div>
              </button>

              <div
                className={`grid overflow-hidden transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  isCollapsed
                    ? "grid-rows-[0fr] opacity-0"
                    : "grid-rows-[1fr] opacity-100"
                }`}
              >
                <div className="min-h-0 overflow-hidden">
                  <div className="grid grid-cols-3 gap-3 px-4 py-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7">
                    {regionPokemon.map((pokemon, index) => {
                      const collectionItem = getCollectionItem(
                        pokemon.dexNumber
                      );
                      const isClaimed = collectionItem?.claimed === true;
                      const hasSelectedCard = Boolean(
                        collectionItem?.selected_card_image
                      );

                      return (
                        <div
                          key={pokemon.dexNumber}
                          onClick={() => {
                            if (collectionItem?.selected_card_image) {
                              setPreviewCard(collectionItem);
                            } else {
                              setSelectedPokemon(pokemon);
                            }
                          }}
                          className={`group card-pop relative aspect-[2.5/3.5] cursor-pointer overflow-hidden rounded-xl border shadow-sm transition-all duration-300 ease-out hover:z-10 hover:-translate-y-1 hover:scale-[1.03] hover:shadow-2xl active:scale-[0.98] ${
                            hasSelectedCard
                              ? "border-neutral-950 bg-neutral-950 shadow-black/40"
                              : isClaimed
                              ? `${OWNED_CARD_GREEN} shadow-green-950/40`
                              : "border-neutral-800 bg-neutral-900"
                          }`}
                          style={{
                            animationDelay: `${Math.min(index, 18) * 22}ms`,
                          }}
                        >
                          {hasSelectedCard ? (
                            <img
                              src={collectionItem?.selected_card_image ?? ""}
                              alt={pokemon.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <>
                              <p className="absolute left-3 top-3 text-lg font-black text-white">
                                {pokemon.dexNumber.toString().padStart(3, "0")}
                              </p>

                              <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 rounded-lg px-2 py-3 text-center">
                                <p className="text-lg font-black text-white md:text-xl">
                                  {pokemon.name}
                                </p>
                              </div>
                            </>
                          )}

                          <button
                            onClick={(event) => {
                              event.stopPropagation();
                              setClaimed(
                                pokemon.dexNumber,
                                pokemon.name,
                                !isClaimed
                              );
                            }}
                            className={`absolute bottom-3 left-1/2 flex h-7 w-7 -translate-x-1/2 items-center justify-center rounded-md border-2 border-white transition-all duration-200 hover:scale-110 active:scale-95 ${
                              hasSelectedCard
                                ? "bg-white opacity-0 group-hover:opacity-100"
                                : isClaimed
                                ? "bg-white opacity-100"
                                : "bg-transparent opacity-100"
                            }`}
                            aria-label={isClaimed ? "Unclaim Pokémon" : "Claim Pokémon"}
                          >
                            <span className="sr-only">
                              {isClaimed ? "Unclaim" : "Claim"}
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>
          );
        })}
      </div>

      {selectedPokemon && (
        <PokemonCardModal
          pokemon={selectedPokemon}
          collectionItem={getCollectionItem(selectedPokemon.dexNumber)}
          onClose={() => setSelectedPokemon(null)}
          loadCollection={loadCollection}
          setClaimed={setClaimed}
        />
      )}
      {previewCard && (
        <CardPreviewModal
          item={previewCard}
          onClose={() => setPreviewCard(null)}
          onEdit={() => {
            const pokemon = pokemonList.find(
              (p) => p.dexNumber === previewCard.dex_number
            );

            setPreviewCard(null);

            if (pokemon) {
              setSelectedPokemon(pokemon);
            }
          }}
        />
      )}
    </div>
  );
}

function CardPreviewModal({
  item,
  onClose,
  onEdit,
}: {
  item: CollectionItem;
  onClose: () => void;
  onEdit: () => void;
}) {
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 backdrop-blur-sm animate-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex flex-col items-center"
      >
        <img
          src={item.selected_card_image ?? ""}
          alt={item.selected_card_name ?? ""}
          className="max-h-[85vh] rounded-2xl shadow-[0_20px_80px_rgba(0,0,0,0.6)]"
        />
        <div className="mt-4 flex w-full items-center justify-between px-2">
          <button
            onClick={onClose}
            className="text-sm font-black uppercase tracking-[0.15em] text-neutral-500 transition-colors hover:text-white text-left"
          >
            Close
          </button>
          <button
            onClick={onEdit}
            className="text-sm font-black uppercase tracking-[0.15em] text-neutral-500 transition-colors hover:text-white text-right"
          >
            Edit
          </button>
        </div>
      </div>
    </div>
  );
}

function PokemonCardModal({
  pokemon,
  collectionItem,
  onClose,
  loadCollection,
  setClaimed,
}: {
  pokemon: Pokemon;
  collectionItem?: CollectionItem;
  onClose: () => void;
  loadCollection: () => Promise<void>;
  setClaimed: (
    dexNumber: number,
    pokemonName: string,
    claimed: boolean
  ) => Promise<void>;
}) {
  const [cards, setCards] = useState<PokemonCard[]>([]);
  const [loading, setLoading] = useState(false);
  const isClaimed = collectionItem?.claimed === true;

  useEffect(() => {
    const loadCards = async () => {
      setLoading(true);

      const cardsForPokemon = await getCardsForPokemon(pokemon.name);

      setCards(cardsForPokemon);
      setLoading(false);
    };

    loadCards();
  }, [pokemon.name]);

  const selectForPokedex = async (card: PokemonCard) => {
    const { error } = await supabase.from("collection").upsert(
      {
        dex_number: pokemon.dexNumber,
        pokemon_name: pokemon.name,
        claimed: true,
        selected_card_id: card.id,
        selected_card_name: card.name,
        selected_card_image: card.images?.large ?? "",
      },
      {
        onConflict: "dex_number",
      }
    );

    if (error) {
      console.error("Error selecting card:", error);
      return;
    }

    await loadCollection();
    onClose();
  };

  const resetPokemon = async () => {
    await setClaimed(pokemon.dexNumber, pokemon.name, false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="animate-in max-h-[88vh] w-full max-w-5xl overflow-y-auto rounded-3xl border border-neutral-800 bg-neutral-950 p-5 shadow-2xl">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-black tracking-[0.25em] text-neutral-500">
              {pokemon.dexNumber.toString().padStart(3, "0")}
            </p>
            <h2 className="text-2xl font-black text-white">{pokemon.name}</h2>
            <p className="text-sm text-neutral-400">
              Choose a representative card or update claimed status.
            </p>
          </div>

          <button
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-neutral-700 bg-neutral-900 text-xl font-black text-white transition-all duration-200 hover:scale-110 hover:bg-neutral-800 active:scale-95"
          >
            ×
          </button>
        </div>

        <div className="mb-5 flex flex-wrap gap-3">
          <button
            onClick={() => setClaimed(pokemon.dexNumber, pokemon.name, !isClaimed)}
            className={`rounded-xl px-4 py-3 font-bold text-white transition-all duration-200 hover:scale-105 active:scale-95 ${
              isClaimed ? "bg-neutral-700 hover:bg-neutral-600" : "bg-green-700 hover:bg-green-600"
            }`}
          >
            {isClaimed ? "Unclaim" : "Claim"}
          </button>

          <button
            onClick={resetPokemon}
            className="rounded-xl bg-red-700 px-4 py-3 font-bold text-white transition-all duration-200 hover:scale-105 hover:bg-red-600 active:scale-95"
          >
            Reset View
          </button>
        </div>

        {loading && <p className="text-neutral-400">Loading cards...</p>}

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {cards.map((card) => (
            <button
              key={card.id}
              onClick={() => selectForPokedex(card)}
              className="rounded-2xl border border-neutral-800 bg-neutral-900 p-3 text-left transition-all duration-300 hover:-translate-y-1 hover:scale-[1.03] hover:border-green-600 hover:shadow-2xl active:scale-[0.98]"
            >
              {card.images?.small && (
                <img
                  src={card.images.small}
                  alt={card.name}
                  className="mb-3 w-full rounded-xl"
                />
              )}
              <p className="font-bold text-white">{card.name}</p>
              <p className="text-sm text-neutral-400">
                {card.set?.name ?? "Unknown Set"}
              </p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function WishlistTab({
  loadCollection,
}: {
  loadCollection: () => Promise<void>;
}) {
  const [searchTerm, setSearchTerm] = useState("");
  const [cards, setCards] = useState<PokemonCard[]>([]);
  const [loading, setLoading] = useState(false);
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);
  const [wishlistCollapsed, setWishlistCollapsed] = useState(false);
  const [resultsCollapsed, setResultsCollapsed] = useState(false);
  const [previewWishlistCard, setPreviewWishlistCard] = useState<WishlistItem | null>(null);
  const [editWishlistCard, setEditWishlistCard] = useState<WishlistItem | null>(null);

  const loadWishlist = async () => {
    const { data, error } = await supabase
      .from("wishlist")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Error loading wishlist:", error);
      return;
    }

    setWishlist(data ?? []);
  };

  useEffect(() => {
    loadWishlist();
  }, []);

  const searchCards = async () => {
    if (!searchTerm.trim()) return;

    setLoading(true);

    const cachedOrApiCards = await searchCardsWithCache(searchTerm);

    setCards(cachedOrApiCards);
    setLoading(false);
  };

  const selectForPokedex = async (card: PokemonCard) => {
    const matchedPokemon = pokemonList.find(
      (pokemon) => pokemon.name.toLowerCase() === card.name.toLowerCase()
    );

    if (!matchedPokemon) {
      alert("Could not match this card to a Pokédex entry.");
      return;
    }

    const { error } = await supabase.from("collection").upsert(
      {
        dex_number: matchedPokemon.dexNumber,
        pokemon_name: matchedPokemon.name,
        claimed: true,
        selected_card_id: card.id,
        selected_card_name: card.name,
        selected_card_image: card.images?.large ?? "",
      },
      {
        onConflict: "dex_number",
      }
    );

    if (error) {
      console.error("Error selecting card:", error);
      return;
    }

    await loadCollection();
    alert(`${card.name} selected for your Pokédex!`);
  };

  const addToWishlist = async (card: PokemonCard) => {
    const matchedPokemon = pokemonList.find(
      (pokemon) => pokemon.name.toLowerCase() === card.name.toLowerCase()
    );

    const { error } = await supabase.from("wishlist").upsert(
      {
        card_id: card.id,
        card_name: card.name,
        pokemon_name: matchedPokemon?.name ?? card.name,
        set_name: card.set?.name ?? "Unknown Set",
        image_url: card.images?.small ?? "",
        market_price: getMarketPrice(card),
        acquired: false,
      },
      {
        onConflict: "card_id",
      }
    );

    if (error) {
      console.error("Error adding to wishlist:", error);
      return;
    }

    await loadWishlist();
    alert(`${card.name} added to your wishlist!`);
  };

  const toggleAcquired = async (item: WishlistItem) => {
    const { error } = await supabase
      .from("wishlist")
      .update({ acquired: !item.acquired })
      .eq("id", item.id);

    if (error) {
      console.error("Error updating wishlist item:", error);
      return;
    }

    await loadWishlist();
  };

  const removeWishlistItem = async (item: WishlistItem) => {
    const { error } = await supabase
      .from('wishlist')
      .delete()
      .eq('id', item.id);

    if (error) {
      console.error('Error removing wishlist item:', error);
      return;
    }

    await loadWishlist();
  };

  return (
    <div>
      <h2 className="mb-2 text-xl font-bold">Card Search</h2>
      <p className="mb-6 text-sm text-neutral-400">
        Search cards, add them to your wishlist, or choose one as your
        representative Pokédex card.
      </p>

      <div className="mb-6 flex gap-2">
        <input
          value={searchTerm}
          onChange={(event) => setSearchTerm(event.target.value)}
          placeholder="Search Bulbasaur, Pikachu..."
          className="w-full rounded-xl bg-neutral-900 px-4 py-3 text-white outline-none transition-all duration-200 placeholder:text-neutral-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20"
        />

        <button
          onClick={searchCards}
          className="rounded-xl bg-red-600 px-4 py-3 font-semibold text-white transition-all duration-200 hover:scale-105 hover:bg-red-500 active:scale-95"
        >
          Search
        </button>
      </div>

      <div className="mb-8">
        <button
          onClick={() => setWishlistCollapsed(!wishlistCollapsed)}
          className="mb-3 flex w-full items-center gap-3 text-left"
        >
          <h3 className="text-lg font-bold">Wishlist</h3>
          <div className="h-px flex-1 bg-neutral-700" />
          <span
            className={`transition-transform duration-300 ${wishlistCollapsed ? "-rotate-90" : "rotate-0"}`}
          >
            ⌄
          </span>
        </button>

        <div
          className={`grid overflow-hidden transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            wishlistCollapsed
              ? "grid-rows-[0fr] opacity-0"
              : "grid-rows-[1fr] opacity-100"
          }`}
        >
          <div className="min-h-0 overflow-hidden">
            {wishlist.length === 0 ? (
              <div className="mb-8 rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
                <p className="font-semibold">No wishlist cards yet</p>
                <p className="text-sm text-neutral-400">
                  Search for a card and tap Add to Wishlist.
                </p>
              </div>
            ) : (
              <div className="mb-8 grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
                {wishlist.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => setPreviewWishlistCard(item)}
                    className="cursor-pointer rounded-xl border border-neutral-800 bg-neutral-900 p-2 transition-all duration-300 hover:-translate-y-1 hover:scale-[1.03] hover:shadow-2xl"
                  >
                    {item.image_url && (
                      <img
                        src={item.image_url}
                        alt={item.card_name}
                        className="mb-2 w-full rounded-lg"
                      />
                    )}

                    <p className="truncate text-sm font-semibold">{item.card_name}</p>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleAcquired(item);
                      }}
                      className={`mt-2 w-full rounded-lg px-2 py-1 text-xs font-semibold text-white transition-all duration-200 hover:scale-105 active:scale-95 ${
                        item.acquired
                          ? "bg-green-700 hover:bg-green-600"
                          : "bg-neutral-700 hover:bg-neutral-600"
                      }`}
                    >
                      {item.acquired ? "Owned" : "Acquire"}
                    </button>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        removeWishlistItem(item);
                      }}
                      className="mt-2 w-full rounded-lg bg-red-700 px-2 py-1 text-xs font-semibold text-white transition-all duration-200 hover:scale-105 hover:bg-red-600 active:scale-95"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <button
        onClick={() => setResultsCollapsed(!resultsCollapsed)}
        className="mb-3 flex w-full items-center gap-3 text-left"
      >
        <h3 className="text-lg font-bold">Search Results</h3>
        <div className="h-px flex-1 bg-neutral-700" />
        <span
          className={`transition-transform duration-300 ${resultsCollapsed ? "-rotate-90" : "rotate-0"}`}
        >
          ⌄
        </span>
      </button>

      {loading && <p className="text-neutral-400">Searching...</p>}

      <div
        className={`grid overflow-hidden transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          resultsCollapsed
            ? "grid-rows-[0fr] opacity-0"
            : "grid-rows-[1fr] opacity-100"
        }`}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
            {cards.map((card) => (
              <div
                key={card.id}
                className="rounded-2xl border border-neutral-800 bg-neutral-900 p-3 transition-all duration-300 hover:-translate-y-1 hover:scale-[1.03] hover:shadow-2xl"
              >
                {card.images?.small && (
                  <img
                    src={card.images.small}
                    alt={card.name}
                    className="mb-3 w-full rounded-xl"
                  />
                )}

                <p className="font-semibold">{card.name}</p>
                <p className="text-sm text-neutral-400">
                  {card.set?.name ?? "Unknown Set"}
                </p>

                <button
                  onClick={() => addToWishlist(card)}
                  className="mt-3 w-full rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white transition-all duration-200 hover:scale-105 hover:bg-blue-500 active:scale-95"
                >
                  Add to Wishlist
                </button>

                <button
                  onClick={() => selectForPokedex(card)}
                  className="mt-3 w-full rounded-lg bg-green-600 px-3 py-2 text-sm font-semibold text-white transition-all duration-200 hover:scale-105 hover:bg-green-500 active:scale-95"
                >
                  Select for Pokédex
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
      {previewWishlistCard && (
        <WishlistPreviewModal
          item={previewWishlistCard}
          onClose={() => setPreviewWishlistCard(null)}
          onEdit={() => {
            setEditWishlistCard(previewWishlistCard);
            setPreviewWishlistCard(null);
          }}
        />
      )}

      {editWishlistCard && (
        <WishlistEditModal
          item={editWishlistCard}
          onClose={() => setEditWishlistCard(null)}
          onToggleOwned={async () => {
            await toggleAcquired(editWishlistCard);
            await loadWishlist();
          }}
          onRemove={async () => {
            await removeWishlistItem(editWishlistCard);
            setEditWishlistCard(null);
          }}
        />
      )}
    </div>
  );
}
function WishlistPreviewModal({
  item,
  onClose,
  onEdit,
}: {
  item: WishlistItem;
  onClose: () => void;
  onEdit: () => void;
}) {
  return (
    <div onClick={onClose} className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 backdrop-blur-sm animate-in">
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-[620px] flex-col items-center"
      >
        <img
          src={item.image_url ?? ''}
          alt={item.card_name}
          className="max-h-[88vh] max-w-[620px] rounded-2xl shadow-[0_20px_80px_rgba(0,0,0,0.6)]"
        />

        <div className="mt-4 flex w-full items-center justify-between px-6">
          <button
            onClick={onClose}
            className="text-sm font-black uppercase tracking-[0.15em] text-neutral-500 transition-all duration-200 hover:scale-110 hover:text-white active:scale-95"
          >
            Close
          </button>

          <button
            onClick={onEdit}
            className="text-sm font-black uppercase tracking-[0.15em] text-neutral-500 transition-all duration-200 hover:scale-110 hover:text-white active:scale-95"
          >
            Edit
          </button>
        </div>
      </div>
    </div>
  );
}

function WishlistEditModal({
  item,
  onClose,
  onToggleOwned,
  onRemove,
}: {
  item: WishlistItem;
  onClose: () => void;
  onToggleOwned: () => void;
  onRemove: () => void;
}) {
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-in w-full max-w-sm rounded-3xl border border-neutral-800 bg-neutral-950 p-6"
      >
        <h3 className="mb-5 text-xl font-black text-white">{item.card_name}</h3>

        <button
          onClick={onToggleOwned}
          className="mb-3 w-full rounded-xl bg-green-700 px-4 py-3 font-bold text-white transition-all duration-200 hover:scale-105 hover:bg-green-600 active:scale-95"
        >
          {item.acquired ? 'Mark Unowned' : 'Mark Owned'}
        </button>

        <button
          onClick={onRemove}
          className="mb-3 w-full rounded-xl bg-red-700 px-4 py-3 font-bold text-white transition-all duration-200 hover:scale-105 hover:bg-red-600 active:scale-95"
        >
          Remove From Wishlist
        </button>

        <button
          onClick={onClose}
          className="w-full rounded-xl bg-neutral-800 px-4 py-3 font-bold text-white transition-all duration-200 hover:scale-105 hover:bg-neutral-700 active:scale-95"
        >
          Close
        </button>
      </div>
    </div>
  );
}