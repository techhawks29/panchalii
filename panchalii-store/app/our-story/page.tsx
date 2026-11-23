import type { Metadata } from 'next';
import Link from 'next/link';
import { InfoPage, Section } from '../../components/InfoPage';

export const metadata: Metadata = { title: 'Our Story — Panchalii', description: 'Why Panchalii exists: handwoven sarees, chosen with care.' };

export default function OurStoryPage() {
  return (
    <InfoPage current="/our-story" eyebrow="Panchalii" title="Our Story" showUpdated={false}
      intro="Tradition meets tomorrow — a story in every drape.">
      <Section title="Why Panchalii">
        <p>
          A saree is never just six yards of fabric. It carries the hands that wove it, the region it comes from, and the moments it will be worn for —
          a wedding, a festival, an ordinary day made special.
        </p>
        <p>
          Panchalii brings these pieces together in one place: silks, handlooms and designer drapes, each chosen for its craft, its fall and the way it
          will feel to wear.
        </p>
      </Section>

      <Section title="What we care about">
        <ul>
          <li><strong>Craft first.</strong> We favour handwoven and hand-finished sarees, and celebrate the small irregularities that make each one unique.</li>
          <li><strong>Honest descriptions.</strong> Fabric, weave and colour are described as accurately as we can, so what arrives is what you chose.</li>
          <li><strong>Careful delivery.</strong> Every piece is checked, folded by hand and packed with care before it ships.</li>
          <li><strong>Real support.</strong> If something isn&apos;t right, a real person will help you put it right.</li>
        </ul>
      </Section>

      <Section title="Explore">
        <p>
          Start with our <Link href="/shop">full collection</Link>, or read how we handle <Link href="/shipping">delivery</Link> and{' '}
          <Link href="/returns">returns</Link>.
        </p>
      </Section>
    </InfoPage>
  );
}
