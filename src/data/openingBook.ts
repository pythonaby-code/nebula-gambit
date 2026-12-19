import { Chess } from 'chess.js';
import type { Lang } from '../i18n/translations';

export interface OpeningEntry {
  eco: string;
  name: Record<Lang, string>;
}

interface RawOpeningLine {
  eco: string;
  ru: string;
  en: string;
  moves: string;
}

const RAW_OPENINGS: RawOpeningLine[] = [
  // Open Games (1. e4 e5)
  { eco: 'C20', ru: 'Открытый дебют', en: 'Open Game', moves: 'e4 e5' },
  { eco: 'C23', ru: 'Дебют слона', en: "Bishop's Opening", moves: 'e4 e5 Bc4' },
  { eco: 'C24', ru: 'Дебют слона: Берлинская защита', en: "Bishop's Opening: Berlin Defense", moves: 'e4 e5 Bc4 Nf6' },
  { eco: 'C25', ru: 'Венская партия', en: 'Vienna Game', moves: 'e4 e5 Nc3' },
  { eco: 'C26', ru: 'Венская партия: защита Фалькбеера', en: 'Vienna Game: Falkbeer Variation', moves: 'e4 e5 Nc3 Nf6' },
  { eco: 'C29', ru: 'Венский гамбит', en: 'Vienna Gambit', moves: 'e4 e5 Nc3 Nf6 f4' },
  { eco: 'C30', ru: 'Королевский гамбит', en: "King's Gambit", moves: 'e4 e5 f4' },
  { eco: 'C33', ru: 'Принятый королевский гамбит', en: "King's Gambit Accepted", moves: 'e4 e5 f4 exf4' },
  { eco: 'C37', ru: 'Гамбит Муцио / коня', en: "King's Gambit Accepted: Knight's Gambit", moves: 'e4 e5 f4 exf4 Nf3' },
  { eco: 'C31', ru: 'Контргамбит Фалькбеера', en: 'Falkbeer Countergambit', moves: 'e4 e5 f4 d5' },
  { eco: 'C40', ru: 'Дебют королевского коня', en: "King's Knight Opening", moves: 'e4 e5 Nf3' },
  { eco: 'C41', ru: 'Защита Филидора', en: 'Philidor Defense', moves: 'e4 e5 Nf3 d6' },
  { eco: 'C42', ru: 'Русская партия (защита Петрова)', en: "Petrov's Defense", moves: 'e4 e5 Nf3 Nf6' },
  { eco: 'C43', ru: 'Русская партия: вариант Стейница', en: "Petrov's Defense: Modern Attack", moves: 'e4 e5 Nf3 Nf6 d4' },
  { eco: 'C42', ru: 'Русская партия: классический вариант', en: "Petrov's Defense: Classical", moves: 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4' },
  { eco: 'C44', ru: 'Шотландская партия', en: 'Scotch Game', moves: 'e4 e5 Nf3 Nc6 d4' },
  { eco: 'C45', ru: 'Шотландская партия: классика', en: 'Scotch Game: Classical', moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4' },
  { eco: 'C45', ru: 'Шотландская партия: вариант Шмидта', en: 'Scotch Game: Schmidt Variation', moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6' },
  { eco: 'C45', ru: 'Шотландская партия: Bc5', en: 'Scotch Game: Classical Variation', moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5' },
  { eco: 'C46', ru: 'Дебют трёх коней', en: 'Three Knights Opening', moves: 'e4 e5 Nf3 Nc6 Nc3' },
  { eco: 'C47', ru: 'Дебют четырёх коней', en: 'Four Knights Game', moves: 'e4 e5 Nf3 Nc6 Nc3 Nf6' },
  { eco: 'C48', ru: 'Четыре коня: испанский вариант', en: 'Four Knights: Spanish Variation', moves: 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5' },
  { eco: 'C49', ru: 'Четыре коня: двойная испанская', en: 'Four Knights: Double Ruy Lopez', moves: 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4' },
  { eco: 'C50', ru: 'Итальянская партия', en: 'Italian Game', moves: 'e4 e5 Nf3 Nc6 Bc4' },
  { eco: 'C51', ru: 'Гамбит Эванса', en: 'Evans Gambit', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4' },
  { eco: 'C53', ru: 'Тишайшая итальянка (Giuoco Piano)', en: 'Giuoco Piano', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3' },
  { eco: 'C54', ru: 'Итальянская партия: c3 и d3', en: 'Giuoco Pianissimo', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3' },
  { eco: 'C54', ru: 'Итальянская партия: классический центр', en: 'Giuoco Piano: Main Line', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4' },
  { eco: 'C55', ru: 'Защита двух коней', en: 'Two Knights Defense', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6' },
  { eco: 'C57', ru: 'Атака жареной печени', en: 'Fried Liver Attack', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7' },
  { eco: 'C58', ru: 'Два коня: вариант Полeрио', en: 'Two Knights Defense: Polerio', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5' },
  { eco: 'C60', ru: 'Испанская партия (Руй Лопес)', en: 'Ruy Lopez', moves: 'e4 e5 Nf3 Nc6 Bb5' },
  { eco: 'C65', ru: 'Испанская партия: Берлинская защита', en: 'Ruy Lopez: Berlin Defense', moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6' },
  { eco: 'C67', ru: 'Испанская партия: Берлинский эндшпиль', en: 'Ruy Lopez: Berlin Endgame', moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8+ Kxd8' },
  { eco: 'C68', ru: 'Испанская партия: разменный вариант', en: 'Ruy Lopez: Exchange Variation', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6' },
  { eco: 'C70', ru: 'Испанская партия: защита Морфи', en: 'Ruy Lopez: Morphy Defense', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4' },
  { eco: 'C78', ru: 'Испанская партия: закрытый вариант', en: 'Ruy Lopez: Morphy Defense, Nf6', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O' },
  { eco: 'C80', ru: 'Испанская партия: открытый вариант', en: 'Ruy Lopez: Open Defense', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4' },
  { eco: 'C84', ru: 'Испанская партия: закрытая система', en: 'Ruy Lopez: Closed Defense', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7' },
  { eco: 'C88', ru: 'Испанская партия: анти-Маршалл', en: 'Ruy Lopez: Closed, Re1', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O' },
  { eco: 'C89', ru: 'Контратака Маршалла', en: 'Ruy Lopez: Marshall Attack', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5' },

  // Semi-Open Games (1. e4 ...)
  { eco: 'B00', ru: 'Дебют королевской пешки', en: "King's Pawn Opening", moves: 'e4' },
  { eco: 'B01', ru: 'Скандинавская защита', en: 'Scandinavian Defense', moves: 'e4 d5' },
  { eco: 'B01', ru: 'Скандинавская защита: Qa5', en: 'Scandinavian Defense: Main Line', moves: 'e4 d5 exd5 Qxd5 Nc3 Qa5' },
  { eco: 'B01', ru: 'Скандинавская защита: Qd6', en: 'Scandinavian Defense: Modern', moves: 'e4 d5 exd5 Qxd5 Nc3 Qd6' },
  { eco: 'B02', ru: 'Защита Алехина', en: "Alekhine's Defense", moves: 'e4 Nf6' },
  { eco: 'B06', ru: 'Современная защита', en: 'Modern Defense', moves: 'e4 g6' },
  { eco: 'B07', ru: 'Защита Пирца-Уфимцева', en: 'Pirc Defense', moves: 'e4 d6 d4 Nf6 Nc3 g6' },
  { eco: 'B10', ru: 'Защита Каро-Канн', en: 'Caro-Kann Defense', moves: 'e4 c6' },
  { eco: 'B12', ru: 'Защита Каро-Канн: закрытый вариант', en: 'Caro-Kann: Advance Variation', moves: 'e4 c6 d4 d5 e5' },
  { eco: 'B12', ru: 'Каро-Канн: вариант Ботвинника / Bf5', en: 'Caro-Kann: Advance, Bf5', moves: 'e4 c6 d4 d5 e5 Bf5' },
  { eco: 'B13', ru: 'Каро-Канн: разменный вариант', en: 'Caro-Kann: Exchange Variation', moves: 'e4 c6 d4 d5 exd5 cxd5' },
  { eco: 'B15', ru: 'Каро-Канн: классический вариант', en: 'Caro-Kann: Classical Variation', moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4' },
  { eco: 'B18', ru: 'Каро-Канн: классика с Bf5', en: 'Caro-Kann: Classical, Bf5', moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5' },
  { eco: 'B17', ru: 'Каро-Канн: вариант Карпова', en: 'Caro-Kann: Karpov Variation', moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7' },
  { eco: 'C00', ru: 'Французская защита', en: 'French Defense', moves: 'e4 e6' },
  { eco: 'C01', ru: 'Французская: разменный вариант', en: 'French Defense: Exchange', moves: 'e4 e6 d4 d5 exd5 exd5' },
  { eco: 'C02', ru: 'Французская: закрытый вариант', en: 'French Defense: Advance', moves: 'e4 e6 d4 d5 e5 c5' },
  { eco: 'C03', ru: 'Французская: вариант Тарраша', en: 'French Defense: Tarrasch', moves: 'e4 e6 d4 d5 Nd2' },
  { eco: 'C11', ru: 'Французская: классический вариант', en: 'French Defense: Classical', moves: 'e4 e6 d4 d5 Nc3 Nf6' },
  { eco: 'C15', ru: 'Французская: вариант Винавера', en: 'French Defense: Winawer', moves: 'e4 e6 d4 d5 Nc3 Bb4' },
  { eco: 'B20', ru: 'Сицилианская защита', en: 'Sicilian Defense', moves: 'e4 c5' },
  { eco: 'B21', ru: 'Гамбит Смитта-Морры', en: 'Smith-Morra Gambit', moves: 'e4 c5 d4 cxd4 c3' },
  { eco: 'B22', ru: 'Сицилианская: вариант Алапина', en: 'Sicilian Defense: Alapin', moves: 'e4 c5 c3' },
  { eco: 'B23', ru: 'Закрытая сицилианская', en: 'Closed Sicilian', moves: 'e4 c5 Nc3' },
  { eco: 'B30', ru: 'Сицилианская: вариант Россолимо', en: 'Sicilian: Rossolimo Variation', moves: 'e4 c5 Nf3 Nc6 Bb5' },
  { eco: 'B32', ru: 'Открытая сицилианская', en: 'Open Sicilian', moves: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4' },
  { eco: 'B33', ru: 'Сицилианская: вариант Свешникова', en: 'Sicilian: Sveshnikov Variation', moves: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5' },
  { eco: 'B35', ru: 'Сицилианская: ускоренный дракон', en: 'Sicilian: Accelerated Dragon', moves: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6' },
  { eco: 'B40', ru: 'Сицилианская: с e6', en: 'Sicilian Defense: French Variation', moves: 'e4 c5 Nf3 e6' },
  { eco: 'B42', ru: 'Сицилианская: вариант Кана', en: 'Sicilian: Kan Variation', moves: 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6' },
  { eco: 'B45', ru: 'Сицилианская: вариант Тайманова', en: 'Sicilian: Taimanov Variation', moves: 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6' },
  { eco: 'B50', ru: 'Сицилианская: с d6', en: 'Sicilian Defense: Modern', moves: 'e4 c5 Nf3 d6' },
  { eco: 'B51', ru: 'Сицилианская: атака Россолимо (Московская)', en: 'Sicilian: Moscow Variation', moves: 'e4 c5 Nf3 d6 Bb5+' },
  { eco: 'B56', ru: 'Сицилианская: классический вариант', en: 'Sicilian: Classical', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6' },
  { eco: 'B70', ru: 'Сицилианская: вариант дракона', en: 'Sicilian: Dragon Variation', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6' },
  { eco: 'B76', ru: 'Дракон: югославская атака', en: 'Sicilian Dragon: Yugoslav Attack', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2' },
  { eco: 'B80', ru: 'Сицилианская: схевенингенский вариант', en: 'Sicilian: Scheveningen', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6' },
  { eco: 'B90', ru: 'Сицилианская: вариант Найдорфа', en: 'Sicilian: Najdorf Variation', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6' },
  { eco: 'B92', ru: 'Найдорф: классическое Be2', en: 'Sicilian Najdorf: Opocensky', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2' },
  { eco: 'B96', ru: 'Найдорф: острое Bg5', en: 'Sicilian Najdorf: Bg5', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5' },

  // Closed Games (1. d4)
  { eco: 'A40', ru: 'Дебют ферзевой пешки', en: "Queen's Pawn Opening", moves: 'd4' },
  { eco: 'D00', ru: 'Дебют ферзевой пешки: d4 d5', en: "Queen's Pawn Game", moves: 'd4 d5' },
  { eco: 'D02', ru: 'Лондонская система', en: 'London System', moves: 'd4 d5 Nf3 Nf6 Bf4' },
  { eco: 'D02', ru: 'Лондонская система (ранний Bf4)', en: 'London System', moves: 'd4 d5 Bf4' },
  { eco: 'D02', ru: 'Лондонская система: классика', en: 'London System: Main Line', moves: 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2' },
  { eco: 'D04', ru: 'Система Колле', en: 'Colle System', moves: 'd4 d5 Nf3 Nf6 e3' },
  { eco: 'D06', ru: 'Ферзевый гамбит', en: "Queen's Gambit", moves: 'd4 d5 c4' },
  { eco: 'D10', ru: 'Славянская защита', en: 'Slav Defense', moves: 'd4 d5 c4 c6' },
  { eco: 'D11', ru: 'Славянская защита: Nf3 Nf6', en: 'Slav Defense: Modern', moves: 'd4 d5 c4 c6 Nf3 Nf6' },
  { eco: 'D15', ru: 'Славянская защита: Nc3', en: 'Slav Defense: Three Knights', moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3' },
  { eco: 'D17', ru: 'Славянская защита: чешский вариант', en: 'Slav Defense: Czech Variation', moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5' },
  { eco: 'D20', ru: 'Принятый ферзевый гамбит', en: "Queen's Gambit Accepted", moves: 'd4 d5 c4 dxc4' },
  { eco: 'D24', ru: 'Принятый ферзевый: классика', en: 'QGA: Classical', moves: 'd4 d5 c4 dxc4 Nf3 Nf6 Nc3' },
  { eco: 'D30', ru: 'Отказанный ферзевый гамбит', en: "Queen's Gambit Declined", moves: 'd4 d5 c4 e6' },
  { eco: 'D31', ru: 'Семиславянская / QGD с Nc3', en: 'QGD: Semi-Slav Setup', moves: 'd4 d5 c4 e6 Nc3' },
  { eco: 'D35', ru: 'Ферзевый гамбит: разменный вариант', en: 'QGD: Exchange Variation', moves: 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5' },
  { eco: 'D37', ru: 'Ферзевый гамбит: классика', en: 'QGD: Three Knights', moves: 'd4 d5 c4 e6 Nc3 Nf6 Nf3' },
  { eco: 'D38', ru: 'Ферзевый гамбит: защита Рагозина', en: 'QGD: Ragozin Defense', moves: 'd4 d5 c4 e6 Nc3 Nf6 Nf3 Bb4' },
  { eco: 'D43', ru: 'Полуславянская защита', en: 'Semi-Slav Defense', moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6' },
  { eco: 'D45', ru: 'Полуславянская: анти-Меран', en: 'Semi-Slav: Anti-Meran', moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7' },
  { eco: 'D47', ru: 'Полуславянская: Меранский вариант', en: 'Semi-Slav: Meran Variation', moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7 Bd3 dxc4 Bxc4 b5' },
  { eco: 'D52', ru: 'Ферзевый гамбит: Кембридж-Спрингс', en: 'QGD: Cambridge Springs', moves: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 e3 c6 Nf3 Qa5' },
  { eco: 'D53', ru: 'Ферзевый гамбит: Bg5', en: 'QGD: Modern Bg5', moves: 'd4 d5 c4 e6 Nc3 Nf6 Bg5' },
  { eco: 'D63', ru: 'Ферзевый гамбит: ортодоксальная защита', en: 'QGD: Orthodox Defense', moves: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7' },

  // Indian Defenses (1. d4 Nf6)
  { eco: 'A45', ru: 'Индийская защита', en: 'Indian Defense', moves: 'd4 Nf6' },
  { eco: 'A45', ru: 'Атака Тромповского', en: 'Trompowsky Attack', moves: 'd4 Nf6 Bg5' },
  { eco: 'A48', ru: 'Лондонская система против Nf6', en: 'London System vs Indian', moves: 'd4 Nf6 Bf4' },
  { eco: 'A57', ru: 'Волжский гамбит (Бенко)', en: 'Benko Gambit', moves: 'd4 Nf6 c4 c5 d5 b5' },
  { eco: 'A60', ru: 'Защита Бенони', en: 'Benoni Defense', moves: 'd4 Nf6 c4 c5 d5' },
  { eco: 'A80', ru: 'Голландская защита', en: 'Dutch Defense', moves: 'd4 f5' },
  { eco: 'A87', ru: 'Голландская: ленинградский вариант', en: 'Dutch Defense: Leningrad', moves: 'd4 f5 c4 Nf6 g3 g6 Bg2 Bg7 Nf3' },
  { eco: 'E00', ru: 'Каталонское начало', en: 'Catalan Opening', moves: 'd4 Nf6 c4 e6 g3' },
  { eco: 'E06', ru: 'Каталонское начало: закрытый вариант', en: 'Catalan Opening: Closed', moves: 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O' },
  { eco: 'E12', ru: 'Новоиндийская защита', en: "Queen's Indian Defense", moves: 'd4 Nf6 c4 e6 Nf3 b6' },
  { eco: 'E20', ru: 'Защита Нимцовича', en: 'Nimzo-Indian Defense', moves: 'd4 Nf6 c4 e6 Nc3 Bb4' },
  { eco: 'E32', ru: 'Защита Нимцовича: классика (Qc2)', en: 'Nimzo-Indian: Classical', moves: 'd4 Nf6 c4 e6 Nc3 Bb4 Qc2' },
  { eco: 'E46', ru: 'Защита Нимцовича: система Рубинштейна', en: 'Nimzo-Indian: Rubinstein', moves: 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O' },
  { eco: 'E60', ru: 'Староиндийская защита', en: "King's Indian Defense", moves: 'd4 Nf6 c4 g6' },
  { eco: 'E61', ru: 'Староиндийская защита: Nc3', en: "King's Indian: Classical Setup", moves: 'd4 Nf6 c4 g6 Nc3 Bg7' },
  { eco: 'E70', ru: 'Староиндийская защита: e4', en: "King's Indian: e4", moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6' },
  { eco: 'E80', ru: 'Староиндийская: вариант Земиша', en: "King's Indian: Sämisch", moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3' },
  { eco: 'E92', ru: 'Староиндийская: классический вариант', en: "King's Indian: Classical", moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5' },
  { eco: 'E97', ru: 'Староиндийская: вариант Мар-дель-Плата', en: "King's Indian: Mar del Plata", moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7' },
  { eco: 'D80', ru: 'Защита Грюнфельда', en: 'Grünfeld Defense', moves: 'd4 Nf6 c4 g6 Nc3 d5' },
  { eco: 'D85', ru: 'Защита Грюнфельда: разменный вариант', en: 'Grünfeld: Exchange Variation', moves: 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7' },

  // Flank Openings
  { eco: 'A00', ru: 'Дебют Берда', en: "Bird's Opening", moves: 'f4' },
  { eco: 'A01', ru: 'Дебют Ларсена', en: 'Larsen Opening', moves: 'b3' },
  { eco: 'A04', ru: 'Дебют Рети', en: 'Réti Opening', moves: 'Nf3' },
  { eco: 'A05', ru: 'Дебют Рети: Nf6', en: 'Réti Opening: King’s Indian Attack', moves: 'Nf3 Nf6 g3' },
  { eco: 'A06', ru: 'Дебют Рети: d5', en: 'Réti Opening: d5', moves: 'Nf3 d5 c4' },
  { eco: 'A07', ru: 'Староиндийское начало', en: "King's Indian Attack", moves: 'Nf3 d5 g3 Nf6 Bg2' },
  { eco: 'A10', ru: 'Английское начало', en: 'English Opening', moves: 'c4' },
  { eco: 'A15', ru: 'Английское начало: Nf6', en: 'English Opening: Anglo-Indian', moves: 'c4 Nf6' },
  { eco: 'A20', ru: 'Английское начало: обращённая сицилианская', en: 'English Opening: Reversed Sicilian', moves: 'c4 e5' },
  { eco: 'A21', ru: 'Английское начало: Nc3', en: 'English Opening: Nc3', moves: 'c4 e5 Nc3' },
  { eco: 'A28', ru: 'Английское начало: четыре коня', en: 'English Opening: Four Knights', moves: 'c4 e5 Nc3 Nf6 Nf3 Nc6' },
  { eco: 'A30', ru: 'Английское начало: симметричный вариант', en: 'English Opening: Symmetrical', moves: 'c4 c5' },
];

function normalizeFenKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

let BOOK_MAP: Map<string, OpeningEntry> | null = null;

function buildBookMap(): Map<string, OpeningEntry> {
  if (BOOK_MAP) return BOOK_MAP;
  const map = new Map<string, OpeningEntry>();
  const chess = new Chess();

  for (const line of RAW_OPENINGS) {
    chess.reset();
    const sans = line.moves.split(/\s+/).filter(Boolean);
    let ok = true;
    for (const san of sans) {
      try {
        chess.move(san);
      } catch {
        ok = false;
        break;
      }
    }
    if (ok) {
      map.set(normalizeFenKey(chess.fen()), {
        eco: line.eco,
        name: { ru: line.ru, en: line.en },
      });
    }
  }
  BOOK_MAP = map;
  return map;
}

export function lookupOpeningByFen(fen: string): OpeningEntry | null {
  const map = buildBookMap();
  return map.get(normalizeFenKey(fen)) ?? null;
}

export function findOpeningForHistory(fens: string[]): OpeningEntry | null {
  const map = buildBookMap();
  for (let i = Math.min(fens.length - 1, 20); i >= 0; i--) {
    const entry = map.get(normalizeFenKey(fens[i]));
    if (entry) return entry;
  }
  return null;
}
