export interface SampleDesignItem {
    id: string;
    name: string;
    sku: string;
    categoryLabel: string;
    filename: string;
    url: string;
    dimensionsLabel: string;
    highlights: string;
    description: string;
}

export const SAMPLE_PRINTABLE_DESIGNS: SampleDesignItem[] = [
    {
        id: 'sample-card-minimalist',
        name: 'Minimalist Solid Card',
        sku: 'VISITING_CARD',
        categoryLabel: 'Visiting Card',
        filename: 'visiting-card-minimalist-solid.png',
        url: '/sample-designs/visiting-card-minimalist-solid.png',
        dimensionsLabel: '1075×720 px • 300 DPI',
        highlights: 'Solid white background • Ideal for OCR + text masking',
        description:
            'Clean minimalist layout with name, designation, company, phone, email, and website.',
    },
    {
        id: 'sample-card-corporate',
        name: 'Corporate Multi-Style Card',
        sku: 'VISITING_CARD',
        categoryLabel: 'Visiting Card',
        filename: 'visiting-card-corporate-multistyle.png',
        url: '/sample-designs/visiting-card-corporate-multistyle.png',
        dimensionsLabel: '1075×720 px • 300 DPI',
        highlights: 'Mixed weights & sizes • Accent sidebar',
        description:
            'Corporate visiting card combining bold headings, italic tagline, and contact rows.',
    },
    {
        id: 'sample-card-modern-logo',
        name: 'Modern Card with Logo & Graphics',
        sku: 'VISITING_CARD',
        categoryLabel: 'Visiting Card',
        filename: 'visiting-card-modern-logo-graphics.png',
        url: '/sample-designs/visiting-card-modern-logo-graphics.png',
        dimensionsLabel: '1075×720 px • 300 DPI',
        highlights: 'OCR text + extractable brand logo',
        description:
            'Modern card featuring a clear geometric brand logo mark and decorative shapes.',
    },
    {
        id: 'sample-card-dark',
        name: 'Dark Emerald Visiting Card',
        sku: 'VISITING_CARD',
        categoryLabel: 'Visiting Card',
        filename: 'visiting-card-dark-background.png',
        url: '/sample-designs/visiting-card-dark-background.png',
        dimensionsLabel: '1075×720 px • 300 DPI',
        highlights: 'Dark background • Inverted OCR contrast',
        description:
            'Deep charcoal-emerald card with light typography and gold geometric emblem.',
    },
    {
        id: 'sample-card-gradient',
        name: 'Gradient / Complex Background Card',
        sku: 'VISITING_CARD',
        categoryLabel: 'Visiting Card',
        filename: 'visiting-card-gradient-complex.png',
        url: '/sample-designs/visiting-card-gradient-complex.png',
        dimensionsLabel: '1075×720 px • 300 DPI',
        highlights: 'Complex gradient • Tests warning & manual cleanup',
        description:
            'Creative gradient card with layered graphics to test complex-background handling.',
    },
    {
        id: 'sample-letterhead-a4',
        name: 'Corporate Letterhead (A4)',
        sku: 'LETTERHEAD_A4',
        categoryLabel: 'Letterhead (A4)',
        filename: 'letterhead-a4-sample.png',
        url: '/sample-designs/letterhead-a4-sample.png',
        dimensionsLabel: '2551×3579 px • 300 DPI',
        highlights: 'ISO A4 + 3mm bleed • Header logo & footer text',
        description:
            'Printable corporate A4 letterhead with brand header, crest logo, and contact footer.',
    },
    {
        id: 'sample-flyer-a5',
        name: 'Marketing Promo Flyer (A5)',
        sku: 'FLYER_A5',
        categoryLabel: 'Flyer (A5)',
        filename: 'flyer-a5-sample.png',
        url: '/sample-designs/flyer-a5-sample.png',
        dimensionsLabel: '1819×2551 px • 300 DPI',
        highlights: 'A5 Half-A4 + 3mm bleed • Promo badge & bullets',
        description:
            'Promotional A5 flyer with bold headline, offer badge, feature list, and CTA footer.',
    },
    {
        id: 'sample-envelope-dl',
        name: 'Executive Envelope (DL)',
        sku: 'ENVELOPE_DL',
        categoryLabel: 'Envelope (DL)',
        filename: 'envelope-dl-sample.png',
        url: '/sample-designs/envelope-dl-sample.png',
        dimensionsLabel: '2669×1370 px • 300 DPI',
        highlights: 'DL 220×110mm + 3mm bleed • Corner logo & return address',
        description:
            'Executive business envelope with return-address block, brand mark, and footer stripe.',
    },
];
