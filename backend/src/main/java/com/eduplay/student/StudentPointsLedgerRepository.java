package com.eduplay.student;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

public interface StudentPointsLedgerRepository
        extends JpaRepository<StudentPointsLedger, Long> {

    List<StudentPointsLedger> findByStudentIdOrderByCreatedAtDesc(Long studentId);

    /** 直接执行单条批量 DELETE SQL，避免先全量查进内存再逐条删除。 */
    @Modifying
    @Query("delete from StudentPointsLedger l where l.studentId = :studentId")
    void deleteByStudentId(@Param("studentId") Long studentId);

    /** 删除班级时一次性清掉整批学生的流水。 */
    @Modifying
    @Query("delete from StudentPointsLedger l where l.studentId in :studentIds")
    void deleteByStudentIdIn(@Param("studentIds") Collection<Long> studentIds);

    boolean existsByIdempotencyKey(String idempotencyKey);
}
