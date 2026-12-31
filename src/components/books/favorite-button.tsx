'use client';

import { Heart } from 'lucide-react';
import { toast } from 'sonner';
import { useFavorites } from '@/hooks/reader/use-favorites';
import { useCollections } from '@/lib/collections-client';
import type { BookListItem } from '@/lib/data';
import { cn } from '@/lib/utils';

const FAVORITES_COLLECTION_ID = 'default-favorites';

interface FavoriteButtonProps {
  book: Pick<BookListItem, 'slug' | 'title' | 'author' | 'coverFrom' | 'coverTo' | 'coverAccent'>;
  className?: string;
  size?: 'sm' | 'md';
}

export function FavoriteButton({ book, className, size = 'md' }: FavoriteButtonProps) {
  const { isFavorite, toggle } = useFavorites();
  const { addBook, removeBook, isBookIn } = useCollections();
  const fav = isFavorite(book.slug) || isBookIn(FAVORITES_COLLECTION_ID, book.slug);
  const dim = size === 'sm' ? 'h-11 w-11' : 'h-11 w-11';

  return (
    <button
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const nextFav = !fav;
        toggle(book);
        if (nextFav) {
          addBook(FAVORITES_COLLECTION_ID, book.slug);
          toast.success('به علاقه‌مندی‌ها اضافه شد');
        } else {
          removeBook(FAVORITES_COLLECTION_ID, book.slug);
          toast.success('از علاقه‌مندی‌ها حذف شد');
        }
      }}
      aria-label={fav ? 'حذف از علاقه‌مندی' : 'افزودن به علاقه‌مندی'}
      aria-pressed={fav}
      className={cn(
        'flex items-center justify-center rounded-full border border-white/20 bg-white/95 text-gold-700 shadow-lg backdrop-blur-md transition-all duration-200 hover:scale-110 active:scale-85 hover:bg-white dark:border-gold-400/25 dark:bg-[#231c15]/95 dark:text-gold-300 dark:hover:bg-[#2e251c]',
        dim,
        className,
      )}
    >
      {fav ? (
        <span key="filled" className="inline-flex animate-heart-pop">
          <Heart className="h-4 w-4 fill-red-500 text-red-500" />
        </span>
      ) : (
        <span key="outline" className="inline-flex transition-transform hover:scale-110">
          <Heart className="h-4 w-4" />
        </span>
      )}
    </button>
  );
}
