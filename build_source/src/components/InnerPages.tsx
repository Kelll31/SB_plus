import { ArrowDown, ArrowUpRight, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import './innerPages.css';

type PagePathProps = { current: string; parent?: { label: string; href: string } };

function PagePath({ current, parent }: PagePathProps) {
  return <nav className="inner-path" aria-label="Хлебные крошки">
    <Link to="/">Главная</Link><ChevronRight size={13} aria-hidden="true"/>
    {parent && <><Link to={parent.href}>{parent.label}</Link><ChevronRight size={13} aria-hidden="true"/></>}
    <span aria-current="page">{current}</span>
  </nav>;
}

type SectionHeroProps = PagePathProps & {
  title: ReactNode;
  description?: string;
  eyebrow?: string;
  image?: { src: string; position?: string };
  actions?: ReactNode;
  aside?: ReactNode;
};

export function SectionHero({ current, parent, title, description, eyebrow, image, actions, aside }: SectionHeroProps) {
  return <section className={`section-hero${image ? ' section-hero-photo' : ''}`} aria-labelledby="section-title">
    {image && <img className="section-hero-image" src={image.src} alt="" fetchPriority="high" style={{ objectPosition: image.position }}/>}
    <div className="container">
      <PagePath current={current} parent={parent}/>
      <div className="section-hero-layout">
        <div className="section-hero-copy">
          {eyebrow && <span className="section-hero-eyebrow">{eyebrow}</span>}
          <h1 id="section-title">{title}</h1>
          {description && <p>{description}</p>}
          {actions && <div className="section-hero-actions">{actions}</div>}
        </div>
        {aside && <div className="section-hero-aside">{aside}</div>}
      </div>
    </div>
  </section>;
}

export function SectionJump({ targetId, children }: { targetId: string; children: ReactNode }) {
  return <button className="button button-light" type="button" onClick={() => {
    const target = document.getElementById(targetId);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }}>{children}<ArrowDown size={17} aria-hidden="true"/></button>;
}

export function InnerAction({ to, children }: { to: string; children: ReactNode }) {
  return <Link className="inner-action" to={to}>{children}<ArrowUpRight size={17} aria-hidden="true"/></Link>;
}
