import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { Seo } from '../components/Shared';
import { InnerAction, SectionHero } from '../components/InnerPages';
import { EMAIL } from '../components/Layout';

export function NotFoundPage() {
  return <div className="inner-page">
    <Seo title="Страница не найдена" description="Страница не найдена. Перейдите к услугам компании СБ+."/>
    <SectionHero current="Ошибка 404" title="Страница не найдена"
      description="Возможно, адрес изменился. Откройте главную страницу или перейдите к услугам."
      actions={<><Link to="/" className="button button-light">На главную<ArrowUpRight size={17} aria-hidden="true"/></Link><Link className="section-hero-link" to="/services">К услугам<ArrowUpRight size={17} aria-hidden="true"/></Link></>}/>
  </div>;
}

export function LegalPage() {
  return <div className="inner-page company-info">
    <Seo title="Информация о компании" description="Информация о сайте и компании СБ+."/>
    <SectionHero current="Информация о компании" title={<>Информация <span>о компании</span></>}
      description="ООО «СБ+» работает с октября 2003 года. Основное направление — системы безопасности и контроля объектов."/>
    <div className="container inner-section company-info-grid">
      <section><h2>Документы и реквизиты</h2><p>Актуальные реквизиты для заключения договора и документы по конкретному виду работ можно запросить у компании. Опубликованные архивные материалы отмечены отдельно.</p>
        <InnerAction to="/documents">Реестр документов</InnerAction>
      </section>
      <section><h2>Информация на сайте</h2><p>Состав, сроки и стоимость работ определяются после обсуждения объекта и закрепляются в договоре.</p></section>
      <section className="company-info-contact"><h2>Контакты</h2><address>Московская область, г. Серпухов, ул. Водонапорная, д. 36, офис 223.</address>
        <a href="tel:+74967760444">+7 (4967) 760-444</a>
        <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
        <InnerAction to="/contacts">Все способы связи</InnerAction>
      </section>
    </div>
  </div>;
}
