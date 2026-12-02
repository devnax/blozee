'use client';

import {
  Check,
  Copy,
  Facebook,
  Linkedin,
  MessageCircle,
  MessageSquare,
  Share2,
  Twitter,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import { getPostPath } from '@/lib/sanitize';

interface SharePostMenuProps {
  postId: number;
  postSlug?: string;
  postType?: string;
  templateType?: string;
  title: string;
  compact?: boolean;
  iconOnly?: boolean;
}

export default function SharePostMenu({
  postId,
  postSlug,
  postType,
  templateType,
  title,
  compact = false,
  iconOnly = false,
}: SharePostMenuProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState('');

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const relativePath = getPostPath({
    id: postId,
    slug: postSlug,
    type: postType,
    templateType,
  });
  const shareUrl = origin ? `${origin}${relativePath}` : relativePath;
  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedText = encodeURIComponent(title);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
        setOpen(false);
      }, 1200);
    } catch {
      // Ignore clipboard restriction
    }
  };

  const socialLinks = [
    {
      label: 'Twitter',
      href: `https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`,
      icon: Twitter,
    },
    {
      label: 'LinkedIn',
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
      icon: Linkedin,
    },
    {
      label: 'Facebook',
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
      icon: Facebook,
    },
    {
      label: 'WhatsApp',
      href: `https://wa.me/?text=${encodedText}%20${encodedUrl}`,
      icon: MessageCircle,
    },
    {
      label: 'Reddit',
      href: `https://www.reddit.com/submit?url=${encodedUrl}&title=${encodedText}`,
      icon: MessageSquare,
    },
  ];

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant={compact ? 'ghost' : 'outline'}
          size="sm"
          aria-label="Share"
          title="Share"
          className={
            iconOnly
              ? 'h-8 px-2.5 text-xs'
              : compact
                ? 'h-8 px-3 text-xs'
                : 'h-8 px-3.5 text-xs'
          }
        >
          <Share2 className="w-4 h-4" />
          {!iconOnly && (
            <span className={compact ? 'hidden sm:inline' : ''}>Share</span>
          )}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" side="top" className="w-48">
        {socialLinks.map((item) => {
          const Icon = item.icon;
          return (
            <DropdownMenuItem key={item.label} asChild>
              <a
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold"
              >
                <Icon className="w-3.5 h-3.5 text-stone-500 dark:text-stone-400 shrink-0" />
                <span>{item.label}</span>
              </a>
            </DropdownMenuItem>
          );
        })}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={(e) => {
            e.preventDefault();
            void handleCopy();
          }}
          className="font-semibold text-[#9a3412] dark:text-[#ea8c55]"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Link Copied' : 'Copy Link'}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
