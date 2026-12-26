import { useMemo, useState } from 'react';
import { useParams } from '@tanstack/react-router';
import { Building2, GraduationCap, Presentation, Users } from 'lucide-react';
import { Button } from '@shared/ui';
import { type Class, useClasses } from '@entities/class';
import {
  AddClassForm,
  EditClassForm,
  DeleteClassAlert,
  ClassSubjectsDialog,
} from '@features/class';
import { useAppSelector } from '@shared/store/hooks';
import { selectRole } from '@features/auth/model/selectors';
import { useTranslation } from '@shared/lib';
import { ClassDetailPanel, EmptyDetailPanel } from '@/pages/class/ui';
import { getClassColumns } from '@/pages/class/ui/ClassColumns';
import { ClassesTable } from '@/pages/class/ui/ClassesTable';

const ClassesPage = () => {
  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [selectedClass, setSelectedClass] = useState<Class | null>(null);
  const [isAddFormOpen, setIsAddFormOpen] = useState(false);
  const [isEditFormOpen, setIsEditFormOpen] = useState(false);
  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false);
  const [subjectsOf, setSubjectsOf] = useState<Class | null>(null);
  const role = useAppSelector(selectRole);
  // The classes are written by the direction; the secretary only places the subjects in them.
  const writesClasses = role === 'admin' || role === 'director' || role === 'super_admin';
  const writesSubjects = writesClasses || role === 'secretary';

  const { t } = useTranslation();
  const { subSchoolId } = useParams({ strict: false });
  const { data: classes = [], isLoading } = useClasses(subSchoolId);

  const filteredData = useMemo(() => {
    if (activeFilter === 'active') return classes.filter((c) => c.isActive);
    if (activeFilter === 'inactive') return classes.filter((c) => !c.isActive);
    return classes;
  }, [activeFilter, classes]);

  const stats = [
    {
      label: 'Total classes',
      value: classes.length,
      icon: GraduationCap,
      accent: 'primary' as const,
    },
    {
      label: 'Élèves inscrits',
      value: classes.reduce((acc, c) => acc + (c.studentsCount || 0), 0),
      icon: Users,
      accent: 'info' as const,
    },
    {
      label: 'Enseignants',
      value: new Set(classes.flatMap((c) => c.teacher ?? [])).size,
      icon: Presentation,
      accent: 'success' as const,
    },
    {
      label: 'Capacité totale',
      value: classes.reduce((acc, c) => acc + c.capacity, 0),
      icon: Building2,
      accent: 'warning' as const,
    },
  ];

  const columns = useMemo(
    () =>
      getClassColumns({
        t,
        onEdit: writesClasses
          ? (classItem) => {
              setSelectedClass(classItem);
              setIsEditFormOpen(true);
            }
          : undefined,
        onDelete: writesClasses
          ? (classItem) => {
              setSelectedClass(classItem);
              setIsDeleteAlertOpen(true);
            }
          : undefined,
        onSubjects: setSubjectsOf,
      }),
    [t, writesClasses],
  );

  const handleRowSelect = (row: Class | null) => {
    setSelectedClass(row);
  };

  const handleAddSuccess = () => {
    setIsAddFormOpen(false);
  };

  const handleEditSuccess = () => {
    setIsEditFormOpen(false);
    setSelectedClass(null);
  };

  const handleDeleteSuccess = () => {
    setIsDeleteAlertOpen(false);
    setSelectedClass(null);
  };

  const filters = [
    { id: 'all', label: 'Tous', value: '' },
    { id: 'active', label: 'Actifs', value: 'true' },
    { id: 'inactive', label: 'Inactifs', value: 'false' },
  ];

  return (
    <>
      <ClassesTable
        columns={columns}
        data={filteredData}
        searchPlaceholder="Rechercher une classe..."
        title="Classes"
        subtitle="Gérez et suivez toutes les classes de votre établissement"
        stats={stats}
        filters={filters}
        activeFilterId={activeFilter}
        onFilterChange={setActiveFilter}
        onRowSelect={handleRowSelect}
        renderDetailPanel={(selected) =>
          selected ? <ClassDetailPanel classItem={selected} /> : <EmptyDetailPanel />
        }
        isLoading={isLoading}
      >
        {writesClasses && (
          <Button className="h-10 rounded-xl gap-2 px-4" onClick={() => setIsAddFormOpen(true)}>
            {t('dashboard.classes.add_class')}
          </Button>
        )}
      </ClassesTable>

      <AddClassForm
        isOpen={isAddFormOpen}
        handleOpen={() => setIsAddFormOpen(false)}
        handleSuccess={handleAddSuccess}
      />

      {selectedClass && (
        <EditClassForm
          classItem={selectedClass}
          isOpen={isEditFormOpen}
          handleOpen={() => setIsEditFormOpen(false)}
          handleSuccess={handleEditSuccess}
        />
      )}

      <ClassSubjectsDialog
        classItem={subjectsOf}
        classes={classes}
        canEdit={writesSubjects}
        onClose={() => setSubjectsOf(null)}
      />

      {selectedClass && (
        <DeleteClassAlert
          classItem={selectedClass}
          isOpen={isDeleteAlertOpen}
          onOpenChange={setIsDeleteAlertOpen}
          handleSuccess={handleDeleteSuccess}
        />
      )}
    </>
  );
};

export default ClassesPage;
