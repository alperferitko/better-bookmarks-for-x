import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { t } from '@/lib/i18n';
import type { Category } from '@/lib/types';
import { CheckIcon, FolderIcon } from './icons';

/** Closes a popover on Escape or on a press anywhere outside it. */
export function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const root = ref.current?.getRootNode() as (Node & ParentNode) | undefined;
    if (!root) return;
    const onPress = (event: Event) => {
      if (ref.current && !event.composedPath().includes(ref.current)) close();
    };
    const onKey = (event: Event) => {
      if ((event as KeyboardEvent).key === 'Escape') close();
    };
    root.addEventListener('pointerdown', onPress, true);
    root.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPress, true);
    return () => {
      root.removeEventListener('pointerdown', onPress, true);
      root.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPress, true);
    };
  }, [open, close]);
  return ref;
}

type PopoverProps = {
  label: string;
  /** What the button shows. */
  trigger: ComponentChildren;
  triggerClass?: string;
  align?: 'up' | 'down';
  /** Marks the button as the target of a first-visit tip. */
  tip?: string;
  /** A state the button shows, such as a repost already made. */
  on?: string | undefined;
  children: (close: () => void) => ComponentChildren;
};

/** A button that opens a small menu styled like X's own menus. */
export function Popover({ label, trigger, triggerClass = 'icon', align = 'down', tip, on, children }: PopoverProps) {
  const [open, setOpen] = useState(false);
  /** Where the menu actually opens: the other way when there is no room on the side asked for. */
  const [side, setSide] = useState(align);
  const close = () => setOpen(false);
  const ref = useDismiss(open, close);
  const menu = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!open) return setSide(align);
    const box = menu.current?.getBoundingClientRect();
    const button = ref.current?.getBoundingClientRect();
    if (!box || !button) return;
    const below = window.innerHeight - button.bottom;
    const above = button.top;
    // Measured as it first opens; turned over only when the other side has more room.
    if (side === 'down' && box.bottom > window.innerHeight - 8 && above > below) setSide('up');
    else if (side === 'up' && box.top < 8 && below > above) setSide('down');
  }, [open]);
  return (
    <div class="pop" ref={ref}>
      <button class={triggerClass} type="button" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} data-tip={tip} data-on={on} onClick={() => setOpen(!open)}>
        {trigger}
      </button>
      {open && (
        <div class="menu" data-align={side} role="menu" ref={menu}>
          {children(close)}
        </div>
      )}
    </div>
  );
}

/** A category's emoji or picture. Without one it shows the first letter of its name, or a folder. */
export function CategoryIcon({ icon, name }: { icon?: string | undefined; name?: string }) {
  const letter = name ? [...name.trim()][0] : undefined;
  if (!icon && letter)
    return (
      <span class="cat-icon initial" aria-hidden="true">
        {letter.toLocaleUpperCase()}
      </span>
    );
  if (!icon) return <FolderIcon />;
  if (icon.startsWith('data:image/')) return <img class="cat-icon" src={icon} alt="" />;
  return (
    <span class="cat-icon emoji" aria-hidden="true">
      {icon}
    </span>
  );
}

type CategoryMenuProps = {
  categories: Category[];
  current: string[];
  onToggle: (categoryId: string, on: boolean) => void;
  onCreate: (name: string) => void;
};

/** The categories a bookmark can be filed under (any number of them), with a field to add a new one. */
export function CategoryMenu({ categories, current, onToggle, onCreate }: CategoryMenuProps) {
  const [name, setName] = useState('');
  return (
    <>
      <div class="menu-title">{t('ui.chooseCategory')}</div>
      {categories.length > 0 && (
        <div class="menu-scroll">
          {categories.map((category) => {
            const on = current.includes(category.id);
            return (
              <button key={category.id} class="item" type="button" role="menuitemcheckbox" aria-checked={on} onClick={() => onToggle(category.id, !on)}>
                <CategoryIcon icon={category.icon} />
                <span class="item-label">{category.name}</span>
                <span class="box" data-on={on}>
                  {on && <CheckIcon />}
                </span>
              </button>
            );
          })}
        </div>
      )}
      <form
        class="menu-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim()) return;
          onCreate(name.trim());
          setName('');
        }}
      >
        <input
          class="field"
          value={name}
          maxLength={60}
          placeholder={`+ ${t('ui.addCategory')}`}
          aria-label={t('ui.addCategory')}
          onInput={(e) => setName(e.currentTarget.value)}
        />
      </form>
    </>
  );
}
