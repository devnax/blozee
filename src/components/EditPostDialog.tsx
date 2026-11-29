'use client';

import InlinePostComposer from '@/components/InlinePostComposer';
import {
  Dialog,
  DialogContent,
  DialogHeader,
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
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto p-4 sm:p-5">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">
            Edit Post
          </DialogTitle>
        </DialogHeader>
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
