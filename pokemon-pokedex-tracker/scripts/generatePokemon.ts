import axios from "axios";
import fs from "fs";

async function generatePokemonFile() {
  const response = await axios.get(
    "https://pokeapi.co/api/v2/pokemon?limit=1025"
  );

  const pokemon = response.data.results.map(
    (p: { name: string }, index: number) => ({
      dexNumber: index + 1,
      name: p.name.charAt(0).toUpperCase() + p.name.slice(1),
    })
  );

  const fileContents = `export type Pokemon = {
  dexNumber: number;
  name: string;
};

export const pokemonList: Pokemon[] = ${JSON.stringify(
    pokemon,
    null,
    2
  )};`;

  fs.writeFileSync("src/data/pokemon.ts", fileContents);

  console.log(`Generated ${pokemon.length} Pokémon`);
}

generatePokemonFile();