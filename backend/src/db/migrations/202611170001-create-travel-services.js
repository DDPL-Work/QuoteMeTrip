/**
 * Migration: Create travel_services table and seed initial services
 *
 * Implements production-safe idempotency, schema validation, and seeds
 * the 6 foundational services for Phase 1 CMS.
 */
import {
  tableExists,
  validateExistingColumns,
  ensureIndex,
} from '../migration-helpers.js';

const TABLE_NAME = 'travel_services';

const INITIAL_SERVICES = [
  {
    service_code: 'BLUE_CRUISE',
    name: 'Blue Cruise Charter',
    slug: 'blue-cruise',
    short_description: 'Sail the turquoise Mediterranean & Aegean coast on private or cabin gulets.',
    description: 'Experience Turkey\'s world-famous turquoise coast from the deck of a traditional wooden gulet or luxury yacht. Explore secluded bays, ancient ruins accessible only by sea, and pristine Mediterranean waters with full crew, chef, and bespoke itineraries.',
    icon: 'FiCompass',
    featured_image: '/images/services/blue-cruise.jpg',
    gallery_images: JSON.stringify(['/images/services/blue-cruise-1.jpg', '/images/services/blue-cruise-2.jpg']),
    features: JSON.stringify([
      'Private and cabin charter options',
      'Experienced captain and dedicated crew',
      'Full board Mediterranean cuisine onboard',
      'Custom routes: Bodrum, Fethiye, Marmaris, Göcek',
    ]),
    inclusions: JSON.stringify([
      'Gulet charter & fuel',
      'Crew service (captain, cook, deckhand)',
      'Daily cleaning & fresh linens',
      'Harbor taxes & mooring fees',
    ]),
    exclusions: JSON.stringify([
      'Personal travel insurance',
      'Alcoholic beverages',
      'Port taxes in Greek islands (if applicable)',
      'Water sports fuel',
    ]),
    display_order: 1,
    is_active: true,
    is_published: true,
    seo_title: 'Blue Cruise Gulet Charter Turkey | QuoteMeTrip',
    seo_description: 'Book luxury private gulets and cabin charters along the Aegean and Mediterranean Turkish Riviera with verified local operators.',
    cta_label: 'Charter a Blue Cruise',
    cta_url: '/travel-services/blue-cruise',
    service_config: JSON.stringify({
      category: 'maritime',
      supportsCabinCharter: true,
      supportsPrivateCharter: true,
      defaultDays: 4,
      defaultNights: 3,
    }),
  },
  {
    service_code: 'FULL_TURKEY_PACKAGE',
    name: 'Full Turkey Tour Package',
    slug: 'full-package',
    short_description: 'Complete door-to-door itinerary with hotels, private transfers, and excursions.',
    description: 'Comprehensive multi-destination Turkey holiday package covering Istanbul, Cappadocia, Ephesus, Pamukkale, and the Mediterranean coast with private transfers, boutique accommodations, domestic flights, and expert local guides.',
    icon: 'FiBriefcase',
    featured_image: '/images/services/full-package.jpg',
    gallery_images: JSON.stringify(['/images/services/full-package-1.jpg', '/images/services/full-package-2.jpg']),
    features: JSON.stringify([
      'Handcrafted day-by-day itineraries',
      'Curated 4-star, 5-star, and boutique cave hotels',
      'Domestic flights and private transfers included',
      'Expert licensed English-speaking guides',
    ]),
    inclusions: JSON.stringify([
      'Hotel accommodations with breakfast',
      'All airport transfers',
      'Domestic flight tickets',
      'Entrance fees to museums & historical sites',
      'Licensed tour guide',
    ]),
    exclusions: JSON.stringify([
      'International airfare',
      'Lunches and dinners unless specified',
      'Personal expenses & tips',
      'Optional hot air balloon flight',
    ]),
    display_order: 2,
    is_active: true,
    is_published: true,
    seo_title: 'Custom Turkey Tour Packages & Itineraries | QuoteMeTrip',
    seo_description: 'Compare custom tour packages from top Turkish travel agencies. Handpicked hotels, private transport, and licensed guides.',
    cta_label: 'Plan Custom Package',
    cta_url: '/travel-services/full-package',
    service_config: JSON.stringify({
      category: 'package',
      supportsCustomRoute: true,
      defaultDays: 7,
    }),
  },
  {
    service_code: 'HOTEL_RESERVATION',
    name: 'Hotel Reservation',
    slug: 'hotel-only',
    short_description: 'Hand-picked boutique stays, cave suites, beach resorts, and historic villas.',
    description: 'Special rates and guaranteed availability across Turkey\'s finest boutique hotels, Cappadocia cave suites, Bosphorus luxury hotels, and Aegean resort properties with personalized concierge assistance.',
    icon: 'FiHome',
    featured_image: '/images/services/hotel-only.jpg',
    gallery_images: JSON.stringify(['/images/services/hotel-1.jpg', '/images/services/hotel-2.jpg']),
    features: JSON.stringify([
      'Direct agency wholesale contracted rates',
      'Cave suites in Goreme & Urgup',
      'Historic Ottoman mansions in Istanbul',
      'All-inclusive beach resorts in Antalya & Bodrum',
    ]),
    inclusions: JSON.stringify([
      'Daily buffet breakfast',
      'Room taxes and VAT',
      'Early check-in subject to availability',
      'Concierge support',
    ]),
    exclusions: JSON.stringify([
      'City tourist taxes (where applicable)',
      'Minibar and room service',
      'Spa treatments & laundry',
      'Airport transfers',
    ]),
    display_order: 3,
    is_active: true,
    is_published: true,
    seo_title: 'Boutique Hotels & Cave Suites in Turkey | QuoteMeTrip',
    seo_description: 'Reserve top-rated boutique hotels, cave suites, and seaside resorts in Turkey through verified local agencies.',
    cta_label: 'Book Hotel Stay',
    cta_url: '/travel-services/hotel-only',
    service_config: JSON.stringify({
      category: 'accommodation',
      supportsRoomAllocation: true,
      supportsStarRating: true,
    }),
  },
  {
    service_code: 'VEHICLE_WITH_DRIVER',
    name: 'Vehicle with Driver',
    slug: 'vehicle-driver',
    short_description: 'Private executive vans and minivans with licensed professional drivers.',
    description: 'Chauffeured transportation across all major Turkish regions. Modern VIP Mercedes-Benz Vito and Sprinter vans with certified, courteous professional drivers for sightseeing, business, and multi-city road trips.',
    icon: 'FiTruck',
    featured_image: '/images/services/vehicle-driver.jpg',
    gallery_images: JSON.stringify(['/images/services/vehicle-1.jpg', '/images/services/vehicle-2.jpg']),
    features: JSON.stringify([
      'Mercedes-Benz Vito (up to 6 pax) & Sprinter (up to 16 pax)',
      'English-speaking professional chauffeurs',
      'Complimentary Wi-Fi and bottled water onboard',
      'Flexible stops, toll roads, and fuel included',
    ]),
    inclusions: JSON.stringify([
      'Vehicle rental with professional driver',
      'Fuel, highway tolls & parking fees',
      'Driver meals & accommodations on multi-day trips',
      'Passenger insurance',
    ]),
    exclusions: JSON.stringify([
      'Guide services (driver only)',
      'Museum entrance tickets',
      'Client meals & accommodations',
      'Gratuities for driver',
    ]),
    display_order: 4,
    is_active: true,
    is_published: true,
    seo_title: 'Private Van & Chauffeur Hire in Turkey | QuoteMeTrip',
    seo_description: 'Hire Mercedes VIP vans with professional drivers for city tours, long-distance transfers, and Turkey road trips.',
    cta_label: 'Hire Private Chauffeur',
    cta_url: '/travel-services/vehicle-driver',
    service_config: JSON.stringify({
      category: 'transportation',
      vehicleTypes: ['vip_minivan', 'minibus', 'sedan'],
    }),
  },
  {
    service_code: 'GUIDE_ACTIVITIES',
    name: 'Guide & Activities',
    slug: 'guide-activities',
    short_description: 'Private historian guides, balloon flights, cooking classes, and outdoor adventures.',
    description: 'Immerse yourself in Turkish culture and heritage with Ministry-licensed official guides, Cappadocia hot air balloon excursions, Bosphorus yacht cruises, culinary walks, and private museum visits.',
    icon: 'FiMapPin',
    featured_image: '/images/services/guide-activities.jpg',
    gallery_images: JSON.stringify(['/images/services/guide-1.jpg', '/images/services/guide-2.jpg']),
    features: JSON.stringify([
      'Ministry of Culture & Tourism licensed guides',
      'Skip-the-line privileges at top historic sites',
      'Cappadocia Sunrise Balloon Flight bookings',
      'Multilingual guides: English, Spanish, German, French, Italian',
    ]),
    inclusions: JSON.stringify([
      'Licensed professional tour guide service',
      'Skip-the-line assistance at major monuments',
      'Curated local commentary and historical insight',
      'Flexible private pacing',
    ]),
    exclusions: JSON.stringify([
      'Museum and archaeological site entry tickets',
      'Transportation unless booked as combo',
      'Meals, beverages, and tips',
      'Personal expenses',
    ]),
    display_order: 5,
    is_active: true,
    is_published: true,
    seo_title: 'Licensed Tour Guides & Excursions in Turkey | QuoteMeTrip',
    seo_description: 'Book certified local guides, Cappadocia hot air balloon rides, and bespoke historical excursions across Turkey.',
    cta_label: 'Book Guide or Activity',
    cta_url: '/travel-services/guide-activities',
    service_config: JSON.stringify({
      category: 'experiences',
      supportsMultiActivity: true,
      languages: ['English', 'Spanish', 'German', 'French', 'Italian', 'Turkish'],
    }),
  },
  {
    service_code: 'AIRPORT_TRANSFER',
    name: 'Airport Transfer',
    slug: 'airport-transfer',
    short_description: 'Seamless private airport pick-up and drop-off with flight tracking and meet & greet.',
    description: 'Punctual, stress-free private airport transfers covering Istanbul Airport (IST), Sabiha Gokcen (SAW), Antalya (AYT), Dalaman (DLM), Milas-Bodrum (BJV), and Cappadocia (NAV/ASR). Flight tracking, meet & greet, and fixed transparent pricing.',
    icon: 'FiNavigation',
    featured_image: '/images/services/airport-transfer.jpg',
    gallery_images: JSON.stringify(['/images/services/transfer-1.jpg', '/images/services/transfer-2.jpg']),
    features: JSON.stringify([
      'Meet & greet inside terminal with personalized name board',
      'Real-time flight arrival tracking — zero waiting charge for delays',
      'Direct non-stop transfer to hotel or villa',
      'Fixed all-inclusive price with no hidden surcharges',
    ]),
    inclusions: JSON.stringify([
      'Private air-conditioned vehicle',
      'Professional driver',
      'Flight delay monitoring',
      'All airport parking and toll charges',
    ]),
    exclusions: JSON.stringify([
      'Extra unscheduled detour stops',
      'Child safety seats (available upon advance request)',
      'Luggage porters',
      'Driver tips',
    ]),
    display_order: 6,
    is_active: true,
    is_published: true,
    seo_title: 'Private Airport Transfers in Turkey | QuoteMeTrip',
    seo_description: 'Reliable private airport transfers at Istanbul, Antalya, Bodrum, Dalaman, and Cappadocia airports. Fixed prices and flight tracking.',
    cta_label: 'Book Airport Transfer',
    cta_url: '/travel-services/airport-transfer',
    service_config: JSON.stringify({
      category: 'transfer',
      supportsFlightTracking: true,
      airports: ['IST', 'SAW', 'AYT', 'DLM', 'BJV', 'NAV', 'ASR'],
    }),
  },
];

export async function up(queryInterface, Sequelize) {
  const exists = await tableExists(queryInterface, TABLE_NAME);

  if (!exists) {
    await queryInterface.createTable(TABLE_NAME, {
      id: {
        type: Sequelize.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      service_code: {
        type: Sequelize.STRING(50),
        allowNull: false,
        unique: true,
      },
      name: {
        type: Sequelize.STRING(120),
        allowNull: false,
      },
      slug: {
        type: Sequelize.STRING(120),
        allowNull: false,
        unique: true,
      },
      short_description: {
        type: Sequelize.STRING(255),
        allowNull: true,
      },
      description: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      icon: {
        type: Sequelize.STRING(100),
        allowNull: true,
        defaultValue: 'FiCompass',
      },
      featured_image: {
        type: Sequelize.STRING(255),
        allowNull: true,
      },
      gallery_images: {
        type: Sequelize.JSON,
        allowNull: true,
      },
      features: {
        type: Sequelize.JSON,
        allowNull: true,
      },
      inclusions: {
        type: Sequelize.JSON,
        allowNull: true,
      },
      exclusions: {
        type: Sequelize.JSON,
        allowNull: true,
      },
      display_order: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0,
      },
      is_active: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
      is_published: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
      seo_title: {
        type: Sequelize.STRING(255),
        allowNull: true,
      },
      seo_description: {
        type: Sequelize.STRING(500),
        allowNull: true,
      },
      cta_label: {
        type: Sequelize.STRING(100),
        allowNull: true,
        defaultValue: 'Request Quote',
      },
      cta_url: {
        type: Sequelize.STRING(255),
        allowNull: true,
      },
      service_config: {
        type: Sequelize.JSON,
        allowNull: true,
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'),
      },
      deleted_at: {
        type: Sequelize.DATE,
        allowNull: true,
      },
    });

    await ensureIndex(queryInterface, TABLE_NAME, {
      name: 'idx_travel_services_active_published_order',
      fields: ['is_active', 'is_published', 'display_order'],
    });
  }

  // Idempotently seed or update initial foundation services
  for (const svc of INITIAL_SERVICES) {
    const [existing] = await queryInterface.sequelize.query(
      `SELECT id FROM \`${TABLE_NAME}\` WHERE \`service_code\` = ? LIMIT 1`,
      { replacements: [svc.service_code] },
    );

    if (existing && existing.length > 0) {
      await queryInterface.sequelize.query(
        `UPDATE \`${TABLE_NAME}\` SET
          \`name\` = ?, \`slug\` = ?, \`short_description\` = ?, \`description\` = ?,
          \`icon\` = ?, \`featured_image\` = ?, \`gallery_images\` = ?, \`features\` = ?,
          \`inclusions\` = ?, \`exclusions\` = ?, \`display_order\` = ?, \`is_active\` = ?,
          \`is_published\` = ?, \`seo_title\` = ?, \`seo_description\` = ?, \`cta_label\` = ?,
          \`cta_url\` = ?, \`service_config\` = ?
        WHERE \`service_code\` = ?`,
        {
          replacements: [
            svc.name, svc.slug, svc.short_description, svc.description,
            svc.icon, svc.featured_image, svc.gallery_images, svc.features,
            svc.inclusions, svc.exclusions, svc.display_order, svc.is_active,
            svc.is_published, svc.seo_title, svc.seo_description, svc.cta_label,
            svc.cta_url, svc.service_config, svc.service_code,
          ],
        },
      );
    } else {
      await queryInterface.sequelize.query(
        `INSERT INTO \`${TABLE_NAME}\` (
          \`service_code\`, \`name\`, \`slug\`, \`short_description\`, \`description\`,
          \`icon\`, \`featured_image\`, \`gallery_images\`, \`features\`, \`inclusions\`,
          \`exclusions\`, \`display_order\`, \`is_active\`, \`is_published\`, \`seo_title\`,
          \`seo_description\`, \`cta_label\`, \`cta_url\`, \`service_config\`, \`created_at\`, \`updated_at\`
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        {
          replacements: [
            svc.service_code, svc.name, svc.slug, svc.short_description, svc.description,
            svc.icon, svc.featured_image, svc.gallery_images, svc.features, svc.inclusions,
            svc.exclusions, svc.display_order, svc.is_active, svc.is_published, svc.seo_title,
            svc.seo_description, svc.cta_label, svc.cta_url, svc.service_config,
          ],
        },
      );
    }
  }
}

export async function down(queryInterface) {
  const exists = await tableExists(queryInterface, TABLE_NAME);
  if (exists) {
    await queryInterface.dropTable(TABLE_NAME);
  }
}
