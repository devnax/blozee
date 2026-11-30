import FeedCollectionClient from '@/components/FeedCollectionClient';

export const metadata = {
  title: 'Liked Posts — blozee',
};

export default function LikedPostsPage() {
  return <FeedCollectionClient mode="liked" />;
}
