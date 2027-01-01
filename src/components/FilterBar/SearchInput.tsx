import { useEffect, useRef } from 'react';
import { useFilter } from '../../context/useFilter';
import { SearchIcon } from '../Icons';
import { present } from '../../../shared/must.ts';
import Clearable from '../Clearable';

export default function SearchInput() {
  const { state, dispatch } = useFilter();
  const box = useRef<HTMLInputElement>(null);

  // React ignores events for an instant as a glide starts. So the box hears the browser itself too.
  useEffect(() => {
    const el = present(box.current);
    const heard = () => dispatch({ type: 'SET_SEARCH', payload: el.value });
    el.addEventListener('input', heard);
    return () => el.removeEventListener('input', heard);
  }, [dispatch]);

  return (
    <div className="relative min-w-0 flex-1 lg:w-44 lg:flex-none xl:w-58 [&>svg]:pointer-events-none [&>svg]:absolute [&>svg]:top-1/2 [&>svg]:left-3.5 [&>svg]:-translate-y-1/2 [&>svg]:text-text3">
      <SearchIcon />
      {/* autocorrect off so iOS does not rewrite game names mid-search */}
      <Clearable value={state.search} onClear={() => dispatch({ type: 'SET_SEARCH', payload: '' })}>
        <input
          ref={box}
          type="text"
          className="h-9 w-full rounded-[999px] border border-field bg-surface pr-3.5 pl-9.5 text-[16px] text-text shadow-(--shadow-sm) outline-none [transition:border-color_0.18s,box-shadow_0.18s] placeholder:text-text3 focus:border-blue focus:shadow-[0_0_0_3px_var(--color-blue-bg2)]"
          placeholder="Search games..."
          value={state.search}
          onChange={(e) => dispatch({ type: 'SET_SEARCH', payload: e.target.value })}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
        />
      </Clearable>
    </div>
  );
}
