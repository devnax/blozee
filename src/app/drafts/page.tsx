import FeedCollectionClient from '@/components/FeedCollectionClient';

export const metadata = {
  title: 'Drafts — blozee',
};

export default function DraftsPage() {
  return <FeedCollectionClient mode="drafts" />;
}
