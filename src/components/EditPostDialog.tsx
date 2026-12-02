'use client';

import InlinePostComposer from '@/components/InlinePostComposer';
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog';
import type { BlogPost } from '@/lib/types';

interface EditPostDialogProps {
  post: BlogPost | null;
  onClose: () => void;
  onUpdated?: (post: BlogPost) => void;
}

export default function EditPostDialog({
  post,
  onClose,
  onUpdated,
}: EditPostDialogProps) {
  return (
    <Dialog
      open={Boolean(post)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-2xl max-h-[90vh] overflow-y-auto p-0 border-0 bg-transparent dark:bg-transparent shadow-none gap-0 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
      >
        <DialogTitle className="sr-only">Edit Post</DialogTitle>
        {post && (
          <InlinePostComposer
            editPost={post}
            defaultExpanded
            hideCourseTemplate
            onUpdated={(updated) => {
              onUpdated?.(updated);
              onClose();
            }}
            onCancelEdit={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
