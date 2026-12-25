/** The finished examples as cards, wherever one is chosen: its picture, its name, what is in it and one button. */
import './start.css';
import { EXAMPLE_PROJECTS } from '../../core/examples';
import type { ExampleProject } from '../../core/exampleTools';
import { Terms } from './terms';

/** Small copies of the examples' own pictures, made by tools/example-pictures.mjs. */
const PICTURES = import.meta.glob('./example-pictures/*.png', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

/** An example's picture. Its name is always beside it, so a screen reader is told nothing twice. */
export function ExamplePicture({ slug, className }: { slug: string; className?: string }) {
  const src = PICTURES[`./example-pictures/${slug}.png`];
  return src ? <img className={`fc-example-picture${className ? ` ${className}` : ''}`} src={src} alt="" width={400} height={225} /> : null;
}

/** `button`: what its button says, the same on every card; `name` finishes it for a screen reader ("… The North Pole"). */
export function ExampleCards({ button, disabled, onPick }: { button: string; disabled: boolean; onPick: (example: ExampleProject) => void }) {
  return (
    <ul className="fc-examples">
      {EXAMPLE_PROJECTS.map((ex) => (
        <li key={ex.slug} className="fc-example" data-example={ex.slug}>
          <ExamplePicture slug={ex.slug} />
          <div className="fc-example-words">
            <h3>{ex.title}</h3>
            <p className="fc-muted"><Terms>{ex.summary}</Terms></p>
            <button type="button" className="rj-btn rj-secondary rj-small" aria-label={`${button}: ${ex.title}`} disabled={disabled} onClick={() => onPick(ex)}>
              {button}
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
