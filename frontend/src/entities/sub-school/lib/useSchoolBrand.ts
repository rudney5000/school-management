import { useEffect, useLayoutEffect } from 'react';
import { useTheme } from 'next-themes';
import { applyBrand, isHexColor, type Mode } from '@shared/lib';
import { useAppSelector } from '@shared/store/hooks';
import { useCurrentSubSchoolId } from '@entities/sub-school/lib/useCurrentSubSchoolId';
import { useSubSchool } from '@entities/sub-school/lib/useSubSchool';

const cacheKey = (subSchoolId: string) => `schoolColor:${subSchoolId}`;

/**
 * Puts the school's colour on the page, for every account of the campus on screen. The colour
 * of the last visit is applied at once, so a reload does not flash the default blue.
 */
export function useSchoolBrand() {
  const subSchoolId = useCurrentSubSchoolId();
  const schoolId = useAppSelector((state) => state.auth.schoolId);
  const { resolvedTheme } = useTheme();
  const mode: Mode = resolvedTheme === 'dark' ? 'dark' : 'light';

  const id = subSchoolId && subSchoolId !== 'select' ? subSchoolId : undefined;
  const { data } = useSubSchool(id, schoolId ?? undefined);

  const remembered = id ? localStorage.getItem(cacheKey(id)) : null;
  const colour = data ? (data.themeColor ?? null) : remembered;

  useEffect(() => {
    if (!id || !data) return;
    if (data.themeColor && isHexColor(data.themeColor)) {
      localStorage.setItem(cacheKey(id), data.themeColor);
    } else {
      localStorage.removeItem(cacheKey(id));
    }
  }, [id, data]);

  useLayoutEffect(() => {
    applyBrand(colour, mode);
    return () => applyBrand(null, mode);
  }, [colour, mode]);
}
