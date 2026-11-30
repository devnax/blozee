import FeedCollectionClient from '@/components/FeedCollectionClient';

export const metadata = {
  title: 'Saved Posts — blozee',
};

export default function SavedPostsPage() {
  return <FeedCollectionClient mode="saved" />;
}
