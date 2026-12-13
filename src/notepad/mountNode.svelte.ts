import { mount, unmount, type Component } from 'svelte';
import type { Block, OptionList } from '../board/types';

export interface AtomHandle<B extends Block> {
  setBlock(block: B): void;
  setLists(lists: OptionList[]): void;
  destroy(): void;
}

export function mountAtom<B extends Block>(
  Comp: Component<{
    block: B;
    lists: OptionList[];
    onChange: (block: B) => void;
    onRemove: () => void;
  }>,
  target: HTMLElement,
  initial: {
    block: B;
    lists: OptionList[];
    onChange: (block: B) => void;
    onRemove: () => void;
  },
): AtomHandle<B> {
  const props = $state({
    block: initial.block,
    lists: initial.lists,
    onChange: initial.onChange,
    onRemove: initial.onRemove,
  });

  const instance = mount(Comp, { target, props });

  return {
    setBlock(block: B) {
      props.block = block;
    },
    setLists(lists: OptionList[]) {
      props.lists = lists;
    },
    destroy() {
      void unmount(instance);
    },
  };
}
