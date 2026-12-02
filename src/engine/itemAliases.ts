/**
 * Hand-written community item abbreviations that Data Dragon's `colloq` lacks. Pure, framework-free.
 * Keyed by the item name as in Data Dragon (normalised at lookup). Entries whose item does not exist
 * in the current patch are simply ignored. See features/search.md.
 */
import type { Item } from '../types';
import { normalizeSearch } from './fuzzySearch';

export const EXTRA_ITEM_ALIASES: Record<string, string[]> = {
  "Lord Dominik's Regards": ['ldr', 'dominiks', 'dominik'],
  "Rabadon's Deathcap": ['dcap', 'rabadons', 'rabadon'],
  "Berserker's Greaves": ['zerks', 'zerk'],
  "Sorcerer's Shoes": ['sorcs'],
  "Mercury's Treads": ['mercs'],
  'Plated Steelcaps': ['tabi', 'tabis', 'steelcaps'],
  'Ionian Boots of Lucidity': ['ionians', 'cdr boots'],
  'Boots of Swiftness': ['swifties'],
  'Spear of Shojin': ['shojin'],
  'Navori Flickerblade': ['navori'],
  'Essence Reaver': ['er'],
  "Death's Dance": ['dd'],
  "Guinsoo's Rageblade": ['guinsoo', 'guinsoos', 'rageblade'],
  "Wit's End": ['wits'],
  'Statikk Shiv': ['shiv'],
  "Runaan's Hurricane": ['runaans', 'runaan'],
  'Kraken Slayer': ['kraken'],
  "Serylda's Grudge": ['serylda', 'seryldas'],
  'Void Staff': ['vs'],
  'Horizon Focus': ['hf'],
  Riftmaker: ['rm'],
  "Nashor's Tooth": ['nashors', 'nashor'],
  "Archangel's Staff": ['archangels', 'aa staff'],
  "Warmog's Armor": ['warmogs', 'wogs', 'warmog'],
  "Randuin's Omen": ['randuins', 'randuin'],
  Thornmail: ['thorn'],
  "Jak'Sho, The Protean": ['jaksho'],
  Hullbreaker: ['hb'],
  'Edge of Night': ['eon'],
  'Maw of Malmortius': ['maw'],
  "Sterak's Gage": ['steraks', 'sterak'],
  'Titanic Hydra': ['th'],
  'Ravenous Hydra': ['rhydra'],
  'Imperial Mandate': ['im'],
  'Locket of the Iron Solari': ['locket'],
  "Mikael's Blessing": ['mikaels', 'mikael'],
  "Rylai's Crystal Scepter": ['rylais', 'rylai'],
  Morellonomicon: ['morello'],
  "Mejai's Soulstealer": ['mejais', 'mejai'],
  "Liandry's Torment": ['liandry', 'liandrys'],
  "Luden's Echo": ['ludens', 'luden'],
  'Lich Bane': ['lich'],
  'Cosmic Drive': ['cosmic'],
  'Moonstone Renewer': ['moonstone'],
  'Mercurial Scimitar': ['scimitar', 'merc scim'],
  "Bami's Cinder": ['bami'],
  'Fiendish Codex': ['codex'],
  "Executioner's Calling": ['exec'],
  'Negatron Cloak': ['negatron'],
  "Giant's Belt": ['belt'],
  'Tear of the Goddess': ['tear'],
  'Experimental Hexplate': ['hexplate'],
  Stormsurge: ['surge'],
  Malignance: ['malig'],
  'Blackfire Torch': ['bft'],
  "Bloodletter's Curse": ['bloodletter'],
  Terminus: ['term'],
  'Yun Tal Wildarrows': ['yuntal'],
  Hubris: ['hubris'],
  "Zhonya's Hourglass": ['zhonyas', 'zhonya'],
  'Guardian Angel': ['ga'],
  'Infinity Edge': ['ie'],
  'Phantom Dancer': ['pd'],
  'Trinity Force': ['tf', 'triforce'],
  'Black Cleaver': ['bc'],
  Bloodthirster: ['bt'],
  "Banshee's Veil": ['banshees', 'banshee'],
  'Frozen Heart': ['fh'],
  'Spirit Visage': ['sv'],
  'Hextech Rocketbelt': ['rocketbelt'],
  'Rod of Ages': ['roa'],
  'Immortal Shieldbow': ['shieldbow'],
  "Youmuu's Ghostblade": ['youmuus', 'youmuu'],
  'Last Whisper': ['lw'],
  "Dead Man's Plate": ['dmp'],
  "Knight's Vow": ['kv'],
  'Rapid Firecannon': ['rfc'],
};

/** Normalised item name -> normalised extra aliases, built once. */
const EXTRA_BY_NAME: Map<string, string[]> = new Map(
  Object.entries(EXTRA_ITEM_ALIASES).map(([name, als]) => [normalizeSearch(name), als.map(normalizeSearch)]),
);

/**
 * Search aliases of an item: `aliases` = Data Dragon `colloq` (score 80), `strong` = hand-written ones
 * (exact match scores 95). An entry in both lists appears only in `strong`.
 */
export function itemSearchAliases(item: Item): { aliases: string[]; strong: string[] } {
  const strong = [...new Set(EXTRA_BY_NAME.get(normalizeSearch(item.name)) ?? [])];
  const aliases = (item.aliases ?? []).filter((a) => !strong.includes(normalizeSearch(a)));
  return { aliases, strong };
}
