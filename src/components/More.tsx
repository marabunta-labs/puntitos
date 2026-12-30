import type { Lang } from '../i18n'
import { track } from '../lib/track'

// This file is the same in Puntitos, Only1, Mazelets, Tanglets and Paintlets: change it in all of them. Printlets gathers them all, so it goes last.
export type Site = 'puntitos' | 'only1' | 'mazelets' | 'tanglets' | 'paintlets' | 'printlets'
/** `foot`: small, under everything. `home`: a start page. `saved`: right after a download. */
type Place = 'foot' | 'home' | 'saved'

const SITES: Record<Site, { name: string; url: string; picture: string }> = {
  puntitos: { name: 'Puntitos', url: 'https://puntitos-puce.vercel.app/', picture: '<rect width="64" height="64" rx="14" fill="#2563eb"/><path d="M12 46 22 16 40 24 52 48" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="1 7" stroke-linecap="round"/><g fill="#fff"><circle cx="12" cy="46" r="6"/><circle cx="22" cy="16" r="6"/><circle cx="40" cy="24" r="6"/></g><circle cx="52" cy="48" r="6" fill="#fbbf24"/>' },
  only1: { name: 'Only1', url: 'https://only1-seven.vercel.app/', picture: '<circle cx="22" cy="32" r="21" fill="#7c3aed"/><circle cx="42" cy="32" r="21" fill="#a78bfa" fill-opacity=".88"/><path d="M10 23l6 10H4z" fill="#fff"/><rect x="49" y="31" width="9" height="9" rx="2" fill="#fff" transform="rotate(15 53.5 35.5)"/><path d="M32 17l4.4 9.4 10.3 1.2-7.6 7.1 2 10.1-9.1-5-9.1 5 2-10.1-7.6-7.1 10.3-1.2z" fill="#fbbf24" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/>' },
  mazelets: { name: 'Mazelets', url: 'https://mazelets.vercel.app/', picture: '<rect width="64" height="64" rx="14" fill="#047857"/><path d="M26 12H12v40h40V12H38M12 26h14v14M38 12v28M26 40h26" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="32" cy="12" r="4.5" fill="#fbbf24"/>' },
  tanglets: { name: 'Tanglets', url: 'https://tanglets.vercel.app/', picture: '<rect width="64" height="64" rx="14" fill="#b45309"/><g fill="none" stroke-linecap="round" stroke-width="7"><path d="M18 10C18 32 46 32 46 54" stroke="#fff"/><path d="M46 10C46 32 18 32 18 54" stroke="#b45309" stroke-width="13" stroke-linecap="butt"/><path d="M46 10C46 32 18 32 18 54" stroke="#fbbf24"/></g>' },
  paintlets: { name: 'Paintlets', url: 'https://paintlets.vercel.app/', picture: '<rect width="64" height="64" rx="14" fill="#fff"/><path d="M8 20a12 12 0 0 1 12-12h20c-8 9-6 16-14 20S10 34 8 42Z" fill="#be185d"/><path d="M40 8h4a12 12 0 0 1 12 12v14c-9 4-13-4-22-1s-9 14-7 23h-7A12 12 0 0 1 8 44v-2c2-8 10-10 18-14S32 17 40 8Z" fill="#fbcfe8"/><path d="M56 34v10a12 12 0 0 1-12 12H27c-2-9-2-20 7-23s13 5 22 1Z" fill="#0ea5e9"/><path d="M20 7h24a13 13 0 0 1 13 13v24a13 13 0 0 1-13 13H20A13 13 0 0 1 7 44V20A13 13 0 0 1 20 7ZM40 8c-8 9-6 16-14 20S10 34 8 42M56 34c-9 4-13-4-22-1s-9 14-7 23" fill="none" stroke="#1f2937" stroke-width="2.5"/>' },
  printlets: { name: 'Printlets', url: 'https://printlets.vercel.app/', picture: '<rect width="64" height="64" rx="14" fill="#1f2937"/><path d="M18 9h20l10 10v33a3 3 0 0 1-3 3H18a3 3 0 0 1-3-3V12a3 3 0 0 1 3-3z" fill="#fff"/><path d="M38 9l10 10H41a3 3 0 0 1-3-3z" fill="#fbbf24"/><path d="M23 45c0-10 17-4 17-14S23 31 23 22" fill="none" stroke="#2563eb" stroke-width="4" stroke-linecap="round" stroke-dasharray=".1 7"/><circle cx="23" cy="22" r="4" fill="#be185d"/><circle cx="23" cy="45" r="4" fill="#047857"/>' },
}

const TEXTS: Record<Lang, Record<Site | 'more' | 'saved', string>> = {
  en: { more: 'More to print', saved: 'Done! Something else to print?', puntitos: 'Connect the dots, from any drawing', only1: 'A card game with your own pictures', mazelets: 'Mazes in the shape of a drawing', tanglets: 'Follow the rope: where does it end?', paintlets: 'A photo to paint by numbers', printlets: 'Ready-made games to print' },
  es: { more: 'Más cosas para imprimir', saved: '¡Listo! ¿Imprimimos algo más?', puntitos: 'Unir los puntos, con cualquier dibujo', only1: 'Un juego de cartas con tus fotos', mazelets: 'Laberintos con la forma de un dibujo', tanglets: 'Sigue la cuerda: ¿adónde llega?', paintlets: 'Una foto para pintar por números', printlets: 'Juegos ya hechos, listos para imprimir' },
  fr: { more: 'D’autres jeux à imprimer', saved: 'C’est prêt ! Autre chose à imprimer ?', puntitos: 'Points à relier, à partir d’un dessin', only1: 'Un jeu de cartes avec ses propres images', mazelets: 'Des labyrinthes en forme de dessin', tanglets: 'Suivre la corde : où mène-t-elle ?', paintlets: 'Une photo à peindre par numéros', printlets: 'Des jeux tout prêts à imprimer' },
  de: { more: 'Mehr zum Ausdrucken', saved: 'Fertig! Noch etwas zum Ausdrucken?', puntitos: 'Punkte verbinden, aus jeder Zeichnung', only1: 'Ein Kartenspiel mit eigenen Bildern', mazelets: 'Labyrinthe in Form einer Zeichnung', tanglets: 'Dem Seil folgen: Wo endet es?', paintlets: 'Malen nach Zahlen aus einem Foto', printlets: 'Fertige Spiele zum Ausdrucken' },
  pt: { more: 'Mais coisas para imprimir', saved: 'Pronto! Imprimimos mais alguma coisa?', puntitos: 'Ligar os pontos, com qualquer desenho', only1: 'Um jogo de cartas com as tuas fotos', mazelets: 'Labirintos com a forma de um desenho', tanglets: 'Segue a corda: onde vai dar?', paintlets: 'Uma foto para pintar por números', printlets: 'Jogos já feitos, prontos a imprimir' },
}

/** Links to the sister sites, in another tab so as not to lose the work. */
export default function More({ here, lang, place }: { here: Site; lang: Lang; place: Place }) {
  const text = TEXTS[lang], title = text[place === 'saved' ? 'saved' : 'more']
  // the other site already picks the language of the browser
  const query = navigator.language.startsWith(lang) ? '' : `?lang=${lang}`
  return (
    <div className={`more ${place}`} role="group" aria-label={title}>
      <strong>{title}</strong>
      {(Object.keys(SITES) as Site[]).filter((s) => s !== here).map((s) => (
        <a key={s} href={SITES[s].url + query} target="_blank" rel="noopener" onClick={() => track('more_click', { project: here, to: s, place })}>
          <svg viewBox="0 0 64 64" aria-hidden="true" dangerouslySetInnerHTML={{ __html: SITES[s].picture }} />
          <span><b>{SITES[s].name}</b>{place !== 'foot' && <small>{text[s]}</small>}</span>
        </a>
      ))}
    </div>
  )
}
