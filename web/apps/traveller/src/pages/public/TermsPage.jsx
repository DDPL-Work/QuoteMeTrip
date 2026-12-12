import { useI18n } from '@troublefree/i18n';
import { SectionHeading } from '@troublefree/ui';
import { usePageMetadata } from '../../hooks/usePageMetadata.js';
import { PublicBreadcrumbs } from '../../components/public/PublicBreadcrumbs.jsx';

export function TermsPage() {
  const { locale } = useI18n();
  const isTr = locale === 'tr';

  usePageMetadata(
    isTr ? 'Kullanım Koşulları — QuoteMeTrip' : 'Terms & Conditions — QuoteMeTrip',
    isTr
      ? 'QuoteMeTrip platform kullanım koşulları, teklif süreci ve acente rezervasyon şartları.'
      : 'QuoteMeTrip marketplace terms of use, quotation process, and agency booking conditions.',
  );

  const sections = isTr
    ? [
        {
          title: '1. Platformun Rolü',
          body: 'QuoteMeTrip, gezginleri onaylı yerel seyahat acenteleriyle buluşturan bir teklif ve rota planlama pazaryeridir. Seyahat hizmetleri doğrudan seçtiğiniz lisanslı acente tarafından sağlanır.',
        },
        {
          title: '2. Teklifler ve Fiyatlandırma',
          body: 'Gezginler için teklif talebi oluşturmak ücretsizdir. Acenteler tarafından sunulan fiyatlar, kapsamlar ve geçerlilik tarihleri her teklifte açıkça belirtilir.',
        },
        {
          title: '3. Rezervasyon, Ödeme ve İptal',
          body: 'Bir teklifi kabul ettiğinizde rezervasyon kaydı oluşturulur. Ödeme koşulları, değişiklik talepleri ve iptal politikaları seçilen acentenin ve onaylanan rezervasyon şartlarının kapsamındadır.',
        },
        {
          title: '4. Kullanıcı Sorumlulukları',
          body: 'Kullanıcılar doğru seyahat ve iletişim bilgileri sağlamayı, platform mesajlaşma kurallarına uymayı ve spam veya yanıltıcı talepler göndermemeyi kabul eder.',
        },
      ]
    : [
        {
          title: '1. Marketplace Role',
          body: 'QuoteMeTrip is a route-first travel planning and quotation marketplace connecting travellers with verified local travel agencies. Travel services are fulfilled directly by the selected licensed agency.',
        },
        {
          title: '2. Quotations & Pricing',
          body: 'Submitting quote requests is free for travellers. Prices, inclusions, exclusions, and validity dates are specified transparently in each agency quotation.',
        },
        {
          title: '3. Bookings, Payments & Cancellations',
          body: 'Accepting a quotation initiates a booking record. Payment schedules, itinerary modifications, and cancellation policies follow the agreed quotation terms with the fulfilling agency.',
        },
        {
          title: '4. User Responsibilities',
          body: 'Users agree to provide accurate contact and itinerary details, communicate respectfully within the platform, and refrain from submitting fraudulent or abusive requests.',
        },
      ];

  return (
    <div className="tf-public-container">
      <PublicBreadcrumbs
        items={[{ label: isTr ? 'Kullanım Koşulları' : 'Terms & Conditions' }]}
      />

      <SectionHeading
        title={isTr ? 'Kullanım Koşulları' : 'Terms & Conditions'}
        subtitle={
          isTr
            ? 'Son güncelleme: Aralık 2026 · QuoteMeTrip platformunu kullanırken geçerli şartlar.'
            : 'Last updated: December 2026 · Terms governing your use of the QuoteMeTrip platform.'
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

export default TermsPage;
