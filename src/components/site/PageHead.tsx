import { Sketch, type ArtName } from "@/components/sketch";

/** The top of every page but the homepage: its title on the petrol field, with a chalk drawing or a card beside it. */
export function PageHead({ id, title, lead, sketch, actions, children }: { id: string; title: React.ReactNode; lead?: React.ReactNode; sketch?: ArtName; /** Buttons under the lead. */ actions?: React.ReactNode; /** Sits beside the title instead of a drawing. */ children?: React.ReactNode }) {
  return (
    <section className="site-page-head site-on-petrol" aria-labelledby={id}>
      <div className="site-wrap site-p-head-in">
        <div>
          <h1 className="site-d1 site-page-title" id={id}>
            {title}
          </h1>
          {lead && <p className="site-lead">{lead}</p>}
          {actions}
        </div>
        {children ?? (sketch && <Sketch name={sketch} draw className="site-page-art" />)}
      </div>
    </section>
  );
}
