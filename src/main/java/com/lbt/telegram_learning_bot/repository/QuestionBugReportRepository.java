package com.lbt.telegram_learning_bot.repository;

import com.lbt.telegram_learning_bot.entity.QuestionBugReport;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface QuestionBugReportRepository extends JpaRepository<QuestionBugReport, Long> {

    @Query("""
            SELECT r FROM QuestionBugReport r
            JOIN FETCH r.question q
            JOIN FETCH q.block b
            JOIN FETCH b.topic t
            JOIN FETCH t.section s
            JOIN FETCH s.course c
            LEFT JOIN FETCH q.prototypeQuestion p
            ORDER BY CASE WHEN r.status = 'OPEN' THEN 0 ELSE 1 END, r.createdAt DESC
            """)
    List<QuestionBugReport> findAllWithContext();

    @Query("""
            SELECT r FROM QuestionBugReport r
            JOIN FETCH r.question q
            JOIN FETCH q.block b
            JOIN FETCH b.topic t
            JOIN FETCH t.section s
            JOIN FETCH s.course c
            LEFT JOIN FETCH q.prototypeQuestion p
            WHERE r.status = :status
            ORDER BY r.createdAt DESC
            """)
    List<QuestionBugReport> findByStatusWithContext(@Param("status") String status);

    long countByStatus(String status);
}
