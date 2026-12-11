package com.eduplay.game;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "tool_product")
@Getter
@Setter
public class ToolProduct {
    @Id
    @Column(name = "tool_code", length = 64)
    private String toolCode;

    @Column(nullable = false, length = 100)
    private String name;

    @Column(nullable = false, length = 512)
    private String description;

    @Column(name = "published_version", length = 32)
    private String publishedVersion;

    @Column(name = "access_mode", nullable = false, length = 16)
    private String accessMode;

    @Column(nullable = false)
    private boolean active;
}
