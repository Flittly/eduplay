package com.eduplay.game;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface ActivationCodeRepository extends JpaRepository<ActivationCode, Long> {

    Optional<ActivationCode> findByCode(String code);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select item from ActivationCode item where item.code = :code")
    Optional<ActivationCode> lockByCode(@Param("code") String code);

    List<ActivationCode> findAllByOrderByCreatedAtDesc();

    long countByStatus(String status);
}
