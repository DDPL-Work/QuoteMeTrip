import { useI18n } from '@troublefree/i18n';
import { SectionHeading } from '@troublefree/ui';
import { usePageMetadata } from '../../hooks/usePageMetadata.js';
import { PublicBreadcrumbs } from '../../components/public/PublicBreadcrumbs.jsx';

export function PrivacyPolicyPage() {
  const { locale } = useI18n();
  const isTr = locale === 'tr';

  usePageMetadata(
    isTr ? 'Gizlilik Politikası — QuoteMeTrip' : 'Privacy Policy — QuoteMeTrip',
    isTr
      ? 'QuoteMeTrip kişisel verilerinizi nasıl toplar, korur ve yalnızca onaylı seyahat acenteleriyle paylaşır.'
      : 'How QuoteMeTrip collects, protects, and shares your travel request details with verified local agencies.',
  );

  const sections = isTr
    ? [
        {
          title: '1. Topladığımız Bilgiler',
          body: 'Hesap oluşturduğunuzda veya teklif talebi gönderdiğinizde adınız, e-posta adresiniz, telefon/WhatsApp bilginiz, seyahat tarihleriniz, destinasyonlarınız ve özel talepleriniz gibi bilgileri toplarız.',
        },
        {
          title: '2. Bilgilerin Kullanımı ve Paylaşımı',
          body: 'Seyahat talebiniz yalnızca talebinizi fiyatlandırması gereken onaylı yerel seyahat acenteleriyle paylaşılır. İletişim bilgileriniz onayınız olmadan üçüncü taraf reklamverenlere satılmaz.',
        },
        {
          title: '3. Veri Güvenliği ve Oturum Çerezleri',
          body: 'Kimlik doğrulama oturumları güvenli HTTP-only çerezler ve şifrelenmiş bağlantılar üzerinden korunur. Erişim belirteçleri tarayıcının kalıcı yerel depolamasında saklanmaz.',
        },
        {
          title: '4. Haklarınız ve İletişim',
          body: 'Hesap bilgilerinizi dilediğiniz zaman profil sayfanızdan güncelleyebilir veya silinmesini talep edebilirsiniz. Gizlilik talepleriniz için İletişim sayfamız üzerinden bize ulaşabilirsiniz.',
        },
      ]
    : [
        {
          title: '1. Information We Collect',
          body: 'When you create an account or submit a quote request, we collect your name, email address, optional phone/WhatsApp number, travel dates, destinations, party size, and trip preferences.',
        },
        {
          title: '2. How We Use & Share Your Information',
          body: 'Your trip details are shared strictly with verified, licensed local travel agencies matched to your request so they can prepare tailored quotations. We never sell personal data to third-party advertisers.',
        },
        {
          title: '3. Security & Session Cookies',
          body: 'Authentication sessions are protected via secure HTTP-only cookies and encrypted transport. Access tokens are kept in memory rather than persistent browser storage.',
        },
        {
          title: '4. Your Rights & Contact',
          body: 'You may access, update, or request deletion of your personal data at any time through your account profile or by reaching out via our Contact page.',
        },
      ];

  return (
    <div className="tf-public-container">
      <PublicBreadcrumbs
        items={[{ label: isTr ? 'Gizlilik Politikası' : 'Privacy Policy' }]}
      />

      <SectionHeading
        title={isTr ? 'Gizlilik Politikası' : 'Privacy Policy'}
        subtitle={
          isTr
            ? 'Son güncelleme: Aralık 2026 · Verilerinizi nasıl koruduğumuzu şeffaf biçimde inceleyin.'
            : 'Last updated: December 2026 · How we protect and handle your travel planning data.'
        }
      />

      <div style={{ maxWidth: '52rem', margin: '0 auto 4rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {sections.map((sec) => (
          <section key={sec.title} className="tf-card" style={{ padding: '1.5rem' }}>
            <h3 style={{ margin: '0 0 0.6rem', fontSize: '1.15rem', color: '#0C4E28' }}>
              {sec.title}
            </h3>
            <p className="tf-card-text" style={{ margin: 0, lineHeight: 1.75 }}>
              {sec.body}
            </p>
          </section>
        ))}
      </div>
    </div>
  );
}

export default PrivacyPolicyPage;
