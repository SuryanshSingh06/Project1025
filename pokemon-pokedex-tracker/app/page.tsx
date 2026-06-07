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

export default function Home() {
  const [activeTab, setActiveTab] = useState<Tab>("pokedex");
  const [collection, setCollection] = useState<CollectionItem[]>([]);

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

  const markClaimed = async (dexNumber: number, pokemonName: string) => {
    const { error } = await supabase.from("collection").upsert(
      {
        dex_number: dexNumber,
        pokemon_name: pokemonName,
        claimed: true,
      },
      {
        onConflict: "dex_number",
      }
    );

    if (error) {
      console.error("Error marking claimed:", error);
      return;
    }

    await loadCollection();
  };

  return (
    <main className="min-h-screen bg-neutral-950 text-white pb-24">
      <header className="sticky top-0 z-10 bg-neutral-950/90 px-4 py-4 backdrop-blur">
        <h1 className="text-2xl font-bold">Pokédex Tracker</h1>
        <p className="text-sm text-neutral-400">
          Track your Pokémon card collection
        </p>
      </header>

      <section className="px-4 py-6">
        {activeTab === "pokedex" && (
          <PokedexTab collection={collection} markClaimed={markClaimed} />
        )}
        {activeTab === "wishlist" && (
          <WishlistTab loadCollection={loadCollection} />
        )}
      </section>

      <nav className="fixed bottom-0 left-0 right-0 border-t border-neutral-800 bg-neutral-950 px-4 py-3">
        <div className="mx-auto grid max-w-md grid-cols-2 gap-3">
          <button
            onClick={() => setActiveTab("pokedex")}
            className={`rounded-2xl px-4 py-3 text-sm font-semibold transition ${
              activeTab === "pokedex"
                ? "bg-red-600 text-white"
                : "bg-neutral-800 text-neutral-300"
            }`}
          >
            Pokédex
          </button>

          <button
            onClick={() => setActiveTab("wishlist")}
            className={`rounded-2xl px-4 py-3 text-sm font-semibold transition ${
              activeTab === "wishlist"
                ? "bg-red-600 text-white"
                : "bg-neutral-800 text-neutral-300"
            }`}
          >
            Wishlist
          </button>
        </div>
      </nav>
    </main>
  );
}

function PokedexTab({
  collection,
  markClaimed,
}: {
  collection: CollectionItem[];
  markClaimed: (dexNumber: number, pokemonName: string) => void;
}) {
  return (
    <div>
      <h2 className="mb-2 text-xl font-bold">Pokédex</h2>
      <p className="mb-6 text-sm text-neutral-400">
        Red = missing, green = owned, image = chosen card.
      </p>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {pokemonList.map((pokemon) => {
          const collectionItem = collection.find(
            (item) => item.dex_number === pokemon.dexNumber
          );

          const isClaimed = collectionItem?.claimed === true;
          const hasSelectedCard = Boolean(collectionItem?.selected_card_image);

          return (
            <div
              key={pokemon.dexNumber}
              className="overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-900"
            >
              {hasSelectedCard ? (
                <img
                  src={collectionItem?.selected_card_image ?? ""}
                  alt={pokemon.name}
                  className="h-56 w-full object-contain bg-neutral-950 p-2"
                />
              ) : (
                <div className="p-4">
                  <p className="text-sm text-neutral-500">
                    #{pokemon.dexNumber.toString().padStart(3, "0")}
                  </p>

                  <p
                    className={`font-semibold ${
                      isClaimed ? "text-green-400" : "text-red-400"
                    }`}
                  >
                    {pokemon.name}
                  </p>

                  {!isClaimed && (
                    <button
                      onClick={() =>
                        markClaimed(pokemon.dexNumber, pokemon.name)
                      }
                      className="mt-4 rounded-lg bg-green-600 px-3 py-2 text-sm font-semibold text-white"
                    >
                      Mark Claimed
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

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

function WishlistTab({
  loadCollection,
}: {
  loadCollection: () => Promise<void>;
}) {
  const [searchTerm, setSearchTerm] = useState("");
  const [cards, setCards] = useState<PokemonCard[]>([]);
  const [loading, setLoading] = useState(false);
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);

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

  const getMarketPrice = (card: PokemonCard) => {
    const prices = card.tcgplayer?.prices;

    if (!prices) return null;

    const firstPrice = Object.values(prices).find(
      (price) => typeof price.market === "number"
    );

    return firstPrice?.market ?? null;
  };

  const searchCards = async () => {
    if (!searchTerm.trim()) return;

    setLoading(true);

    const response = await fetch(
      `https://api.pokemontcg.io/v2/cards?q=name:${searchTerm}`
    );

    const result = await response.json();

    setCards(result.data ?? []);
    setLoading(false);
  };

  const selectForPokedex = async (card: PokemonCard) => {
    const matchedPokemon = pokemonList.find(
      (pokemon) =>
        pokemon.name.toLowerCase() === card.name.toLowerCase()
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
        selected_card_image: card.images.large,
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
        set_name: card.set.name,
        image_url: card.images.small,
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
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search Bulbasaur, Pikachu..."
          className="w-full rounded-xl bg-neutral-900 px-4 py-3 text-white outline-none"
        />

        <button
          onClick={searchCards}
          className="rounded-xl bg-red-600 px-4 py-3 font-semibold text-white"
        >
          Search
        </button>
      </div>

      <div className="mb-8">
        <h3 className="mb-3 text-lg font-bold">Wishlist</h3>

        {wishlist.length === 0 ? (
          <div className="rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
            <p className="font-semibold">No wishlist cards yet</p>
            <p className="text-sm text-neutral-400">
              Search for a card and tap Add to Wishlist.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
            {wishlist.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-neutral-800 bg-neutral-900 p-3"
              >
                {item.image_url && (
                  <img
                    src={item.image_url}
                    alt={item.card_name}
                    className="mb-3 w-full rounded-xl"
                  />
                )}

                <p className="font-semibold">{item.card_name}</p>
                <p className="text-sm text-neutral-400">{item.set_name}</p>
                <p className="mt-1 text-sm text-neutral-300">
                  {item.market_price
                    ? `$${item.market_price.toFixed(2)}`
                    : "No price found"}
                </p>

                <button
                  onClick={() => toggleAcquired(item)}
                  className={`mt-3 w-full rounded-lg px-3 py-2 text-sm font-semibold text-white ${
                    item.acquired ? "bg-green-600" : "bg-neutral-700"
                  }`}
                >
                  {item.acquired ? "Acquired" : "Mark Acquired"}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <h3 className="mb-3 text-lg font-bold">Search Results</h3>

      {loading && <p className="text-neutral-400">Searching...</p>}

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
        {cards.map((card) => (
          <div
            key={card.id}
            className="rounded-2xl border border-neutral-800 bg-neutral-900 p-3"
          >
            <img
              src={card.images.small}
              alt={card.name}
              className="mb-3 w-full rounded-xl"
            />

            <p className="font-semibold">{card.name}</p>
            <p className="text-sm text-neutral-400">{card.set.name}</p>

            <button
              onClick={() => addToWishlist(card)}
              className="mt-3 w-full rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white"
            >
              Add to Wishlist
            </button>

            <button
              onClick={() => selectForPokedex(card)}
              className="mt-3 w-full rounded-lg bg-green-600 px-3 py-2 text-sm font-semibold text-white"
            >
              Select for Pokédex
            </button>
          </div>
        ))}
        
      </div>
    </div>
  );
}