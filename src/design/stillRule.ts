/** Whether motion that runs on its own (the equalizer, scrolling texts) stands still: the system reduces motion and Keep animations is off. */
export const stillWanted = (reduced: boolean, keep: boolean): boolean => reduced && !keep;
